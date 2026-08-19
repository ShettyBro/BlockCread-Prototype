const prisma = require('../lib/prisma');
const PDFService = require('./PDFService');
const WebPService = require('./WebPService');
const QRService = require('./QRService');
const KeyService = require('./KeyService');
const { buildCanonicalCredential } = require('../lib/crypto/jcs');
const { credentialHash, artifactHash, certIdHashBytes } = require('../lib/crypto/hash');
const filebase = require('../lib/storage/filebase');
const r2 = require('../lib/storage/r2');
const registry = require('../lib/blockchain/registry');
const CommitmentService = require('./CommitmentService');
const { mergeManualFieldValues } = require('../lib/manualFieldValues');
const crypto = require('crypto');

function sha256hexOf(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

// SRS §6.4A, §70, §72.1-§72.5, §92 (M7): orchestrates the full artifact pipeline for a
// single certificate version: render PDF -> enforce 2MB limit -> render WebP -> compute
// credential_hash -> institution ECDSA signature -> Filebase upload (PDF, canonical) ->
// R2 upload (WebP) -> write storage_objects + certificate_artifacts rows -> anchor on the
// configured EVM network (Ethereum Sepolia at present; originally Polygon Amoy) -> write
// blockchain_transactions + blockchain_certificate_records.
//
// Storage (Filebase/R2) and blockchain steps are all live-verified with real
// credentials against a real deployed contract.
async function processCertificateArtifacts(certificateVersionId) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  const certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id } });
  const snapshot = await prisma.certificate_snapshots.findUnique({ where: { certificate_version_id: version.id } });
  const template = await prisma.certificate_templates.findUnique({ where: { id: version.template_id } });
  const templateFields = await prisma.template_fields.findMany({ where: { template_id: template.id } });
  const institution = await prisma.institutions.findUnique({ where: { id: certificate.institution_id } });

  const fieldValues = mergeManualFieldValues(templateFields, {
    qualification: snapshot.qualification,
    course: snapshot.course,
    specialization: snapshot.specialization,
    // student_identifier/semester are real certificate_snapshots columns
    // (SnapshotService.buildSnapshot already populates both) that were never actually
    // surfaced to the renderer — a real, confirmed gap, not by design.
    student_identifier: snapshot.student_identifier,
    semester: snapshot.semester,
    cgpa: snapshot.cgpa !== null ? Number(snapshot.cgpa).toFixed(1) : undefined,
    backlogs: snapshot.backlogs,
    graduation_year: snapshot.graduation_year,
    institution_name: snapshot.institution_name,
    ...Object.fromEntries(
      templateFields
        .filter((f) => f.field_key === 'name')
        .map((f) => [f.field_key, snapshot.student_name]),
    ),
  });

  const qrPngBuffer = await QRService.generateQrPng(certificate.certificate_id);

  // §71.1: an institution-uploaded background (TemplateService.uploadBackground) is
  // optional — a template can still be activated and issued against without one, in which
  // case both renderers fall back to a blank page, exactly as before this was wired up.
  let backgroundPngBuffer;
  if (template.storage_object_id) {
    const backgroundObject = await prisma.storage_objects.findUnique({ where: { id: template.storage_object_id } });
    if (backgroundObject && backgroundObject.status === 'ACTIVE') {
      backgroundPngBuffer = await r2.download(backgroundObject.bucket, backgroundObject.object_key);
    }
  }

  const pdfBuffer = await PDFService.renderCertificatePdf({
    template,
    templateFields,
    fieldValues,
    qrPngBuffer,
    certificateId: certificate.certificate_id,
    backgroundPngBuffer,
  });

  const webpBuffer = await WebPService.renderVerificationWebp({
    template,
    templateFields,
    fieldValues,
    certificateId: certificate.certificate_id,
    qrPngBuffer,
    backgroundPngBuffer,
  });

  // Captured once and reused for the canonical credential, the stored issued_at column,
  // and the on-chain issuedAt: VerificationService recomputes credential_hash using the
  // STORED issued_at, so signing against a different, separately-captured timestamp here
  // would make every certificate fail self-verification as TAMPERED (credential_hash
  // mismatch) the moment it was first checked.
  const issuedAtDate = new Date();

  // SRS §70.4/§84.1: credential_hash over the canonical credential, never the PDF bytes.
  const canonicalCredential = buildCanonicalCredential({
    certificateId: certificate.certificate_id,
    versionNumber: version.version_number,
    credentialType: certificate.certificate_type,
    issuerIdentifier: institution.institution_code,
    issuerName: institution.name,
    subjectIdentifier: snapshot.student_identifier,
    subjectName: snapshot.student_name,
    qualification: snapshot.qualification,
    course: snapshot.course,
    specialization: snapshot.specialization,
    semester: snapshot.semester,
    cgpa: snapshot.cgpa,
    backlogs: snapshot.backlogs,
    graduationYear: snapshot.graduation_year,
    issuedAt: issuedAtDate.toISOString(),
  });
  const credHash = credentialHash(canonicalCredential);
  const { signature } = await KeyService.loadAndSign(certificate.institution_id, Buffer.from(credHash, 'hex'));

  const pdfArtifactHash = artifactHash(pdfBuffer);
  const webpArtifactHash = artifactHash(webpBuffer);

  const cryptoProfile = await prisma.cryptographic_profiles.findUnique({ where: { profile_id: 'BC-CRED-V1' } });
  const issuerKey = await prisma.institution_keys.findFirst({
    where: { institution_id: certificate.institution_id, status: 'ACTIVE' },
  });

  const result = await prisma.$transaction(async (tx) => {
    await tx.certificate_versions.update({
      where: { id: version.id },
      data: {
        credential_hash: credHash,
        signature_bytes: signature,
        signature_algorithm: 'ECDSA-P256-SHA256',
        signature_encoding: 'RAW_RS_64',
        cryptographic_profile_id: cryptoProfile.id,
        issuer_key_id: issuerKey.id,
        issued_at: issuedAtDate,
      },
    });

    // R2: verification WebP (never the source of truth for validity — §6.4A).
    // upsert, not create: object_key is deterministic (institution+certificate ID), so a
    // job retried after this transaction previously committed but a *later* step failed
    // (anchorOnChain, self-verification) would otherwise hit the (provider, bucket,
    // object_key) unique constraint re-running from the top of this function — found via
    // live testing against real infrastructure (a real ArtifactService.js retry produced
    // exactly this P2002-equivalent failure). Same fix class as VCService's cache upsert.
    const webpKey = `certificates/verification/${certificate.institution_id}/${certificate.certificate_id}.webp`;
    await r2.upload(process.env.R2_BUCKET, webpKey, webpBuffer, 'image/webp');
    const webpStorageObject = await tx.storage_objects.upsert({
      where: { provider_bucket_object_key: { provider: 'CLOUDFLARE_R2', bucket: process.env.R2_BUCKET, object_key: webpKey } },
      create: {
        institution_id: certificate.institution_id,
        provider: 'CLOUDFLARE_R2',
        object_kind: 'CERTIFICATE_WEBP',
        bucket: process.env.R2_BUCKET,
        object_key: webpKey,
        content_type: 'image/webp',
        size_bytes: webpBuffer.length,
        sha256: webpArtifactHash,
        status: 'ACTIVE',
      },
      update: { size_bytes: webpBuffer.length, sha256: webpArtifactHash, status: 'ACTIVE', deleted_at: null },
    });
    await tx.certificate_artifacts.upsert({
      where: { certificate_version_id_artifact_type: { certificate_version_id: version.id, artifact_type: 'WEBP' } },
      create: {
        institution_id: certificate.institution_id,
        certificate_version_id: version.id,
        artifact_type: 'WEBP',
        storage_object_id: webpStorageObject.id,
        artifact_hash: webpArtifactHash,
      },
      update: { storage_object_id: webpStorageObject.id, artifact_hash: webpArtifactHash, deleted_at: null },
    });

    // Filebase: canonical PDF (source-of-truth decentralized artifact — §6.4A). Same
    // retry-safety reasoning as the WebP upsert above — pdfKey is equally deterministic.
    const { key: pdfKey, cid } = await filebase.uploadCertificatePdf(
      process.env.FILEBASE_BUCKET || 'blockcred',
      certificate.certificate_id,
      pdfBuffer,
    );
    const pdfStorageObject = await tx.storage_objects.upsert({
      where: {
        provider_bucket_object_key: {
          provider: 'FILEBASE_IPFS',
          bucket: process.env.FILEBASE_BUCKET || 'blockcred',
          object_key: pdfKey,
        },
      },
      create: {
        institution_id: certificate.institution_id,
        provider: 'FILEBASE_IPFS',
        object_kind: 'CERTIFICATE_PDF',
        bucket: process.env.FILEBASE_BUCKET || 'blockcred',
        object_key: pdfKey,
        cid,
        content_type: 'application/pdf',
        size_bytes: pdfBuffer.length,
        sha256: pdfArtifactHash,
        status: 'ACTIVE',
      },
      update: { cid, size_bytes: pdfBuffer.length, sha256: pdfArtifactHash, status: 'ACTIVE', deleted_at: null },
    });
    await tx.certificate_artifacts.upsert({
      where: { certificate_version_id_artifact_type: { certificate_version_id: version.id, artifact_type: 'PDF' } },
      create: {
        institution_id: certificate.institution_id,
        certificate_version_id: version.id,
        artifact_type: 'PDF',
        storage_object_id: pdfStorageObject.id,
        artifact_hash: pdfArtifactHash,
      },
      update: { storage_object_id: pdfStorageObject.id, artifact_hash: pdfArtifactHash, deleted_at: null },
    });

    return { credentialHash: credHash, pdfArtifactHash, webpArtifactHash, cid };
  });

  await anchorOnChain({
    version,
    certificate,
    institution,
    issuerKey,
    credHash,
    artifactHash: result.pdfArtifactHash,
    issuedAtDate,
  });

  // Roadmap M9: Poseidon commitments for ZKP-enabled claims, generated at issuance
  // time. Best-effort — a commitment-generation failure never blocks a certificate
  // from reaching VALID (same "delivery-layer failures don't invalidate certificates"
  // reasoning; no trigger requires these rows to exist).
  await CommitmentService.generateCommitmentsForVersion(version.id).catch((err) => {
    console.error(`Commitment generation failed for certificate_version ${version.id}:`, err.message);
  });

  return result;
}

// SRS §92.1, roadmap M7 "anchorCertificate hash inputs" (exact formulas):
//   certificateIdHash = SHA-256(UTF-8(certificate_id))
//   institutionIdHash = SHA-256(UTF-8(institution.id::text))
//   issuerKeyIdHash   = SHA-256(UTF-8(institution_keys.key_id))
//   artifactHash      = the canonical (PDF) artifact_hash, decoded to bytes32
// Idempotent: skips if a blockchain_certificate_records row already exists for this
// version (e.g. a retried job after a transient chain failure) rather than re-anchoring
// and wasting gas — the contract itself would also reject a duplicate anchor.
async function anchorOnChain({ version, certificate, institution, issuerKey, credHash, artifactHash: pdfArtifactHash, issuedAtDate }) {
  const existing = await prisma.blockchain_certificate_records.findUnique({
    where: { certificate_version_id: version.id },
  });
  if (existing) return existing;

  const certificateIdHashHex = `0x${certIdHashBytes(certificate.certificate_id).toString('hex')}`;
  const institutionIdHashHex = `0x${sha256hexOf(institution.id)}`;
  const issuerKeyIdHashHex = `0x${sha256hexOf(issuerKey.key_id)}`;
  const credentialHashHex = `0x${credHash}`;
  const artifactHashHex = `0x${pdfArtifactHash}`;
  const issuedAtUnix = Math.floor(issuedAtDate.getTime() / 1000);
  const cryptoProfile = await prisma.cryptographic_profiles.findUnique({ where: { profile_id: 'BC-CRED-V1' } });

  // A prior attempt for this version may have already confirmed the on-chain anchor
  // transaction and then crashed before writing blockchain_certificate_records. Since the
  // contract permanently rejects a duplicate certificateIdHash, blindly retrying
  // anchorCertificate here would revert on-chain instead of failing softly. Reusing the
  // already-CONFIRMED transaction avoids resubmitting.
  let txRow = await prisma.blockchain_transactions.findFirst({
    where: { certificate_version_id: version.id, transaction_type: 'CERTIFICATE_ANCHOR', status: 'CONFIRMED' },
  });

  if (!txRow) {
    txRow = await prisma.blockchain_transactions.create({
      data: {
        institution_id: certificate.institution_id,
        certificate_version_id: version.id,
        network: registry.getNetworkEnumValue(),
        contract_address: process.env.POLYGON_CONTRACT_ADDRESS,
        transaction_type: 'CERTIFICATE_ANCHOR',
        status: 'PENDING',
        submitted_at: new Date(),
      },
    });

    let anchorResult;
    try {
      anchorResult = await registry.anchorCertificate(
        certificateIdHashHex,
        credentialHashHex,
        institutionIdHashHex,
        issuerKeyIdHashHex,
        artifactHashHex,
        issuedAtUnix,
      );
    } catch (err) {
      await prisma.blockchain_transactions.update({
        where: { id: txRow.id },
        data: { status: 'FAILED', error_message: String(err.message || err).slice(0, 2000) },
      });
      throw err; // retryable by jobProcessor — a chain/network failure is transient
    }

    txRow = await prisma.blockchain_transactions.update({
      where: { id: txRow.id },
      data: {
        status: 'CONFIRMED',
        transaction_hash: anchorResult.txHash,
        block_number: anchorResult.blockNumber,
        confirmed_at: new Date(),
        confirmations: 1,
      },
    });
  }

  return prisma.blockchain_certificate_records.create({
    data: {
      institution_id: certificate.institution_id,
      issuer_key_id: issuerKey.id,
      certificate_version_id: version.id,
      blockchain_transaction_id: txRow.id,
      certificate_id_hash: certIdHashBytes(certificate.certificate_id).toString('hex'),
      institution_id_hash: sha256hexOf(institution.id),
      issuer_key_id_hash: sha256hexOf(issuerKey.key_id),
      credential_hash: credHash,
      artifact_hash: pdfArtifactHash,
      canonicalization_version: 'v1',
      issuer_public_key: issuerKey.public_key,
      issued_at: issuedAtDate,
      cryptographic_profile_id: cryptoProfile.id,
    },
  });
}

module.exports = { processCertificateArtifacts };
