/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { buildCanonicalCredential, canonicalBytes } = require('../lib/crypto/jcs');
const { credentialHash: computeCredentialHash, artifactHash, certIdHashBytes } = require('../lib/crypto/hash');
const { verify: ecdsaVerify } = require('../lib/crypto/ecdsa');
const { verifyProof } = require('../lib/crypto/merkle');
const { pemToRawPublicKey } = require('../lib/keyCrypto');
const filebase = require('../lib/storage/filebase');
const r2 = require('../lib/storage/r2');
const registry = require('../lib/blockchain/registry');
const crypto = require('crypto');

// The single shared verification engine used by every surface (public page, browser
// extension, student portal, recruiter, partner API, self-verification). Runs all 13
// steps and returns one of the 9 result taxonomy values. Never throws for expected
// verification outcomes (NOT_FOUND, TAMPERED, etc.); only for genuine unexpected
// errors, which callers should map to INTERNAL_ERROR.

// authentic reflects "no evidence of tampering/forgery": it is independent of current
// validity/availability. A REVOKED certificate is still authentic:true (it was
// genuinely, validly issued, then later revoked). NOT_FOUND, MALFORMED_ID, and
// TAMPERED are the only statuses where authentic is false; every other status is only
// reachable after credential_hash/signature checks (steps 6-7) already passed without
// detecting tampering.
const NOT_AUTHENTIC_STATUSES = new Set(['NOT_FOUND', 'MALFORMED_ID', 'TAMPERED', 'INTERNAL_ERROR']);

function result(status, extra = {}) {
  return { status, authentic: !NOT_AUTHENTIC_STATUSES.has(status), ...extra };
}

// internal.selfVerification is never set by any external caller (public route,
// extension, partner API): it exists only so SelfVerificationService can distinguish
// "all checks passed, still ISSUED, ready to promote to VALID" from a genuine
// VERIFICATION_UNAVAILABLE. The frozen public taxonomy (9 values, no ISSUED) is
// otherwise always exactly what's returned.
async function verifyCertificate(certificateId, verificationType, req, internal = {}) {
  let finalResult;
  let certificateVersionId = null;

  try {
    // Step 1: format validation.
    if (!/^[A-Za-z0-9]{10}$/.test(certificateId || '')) {
      finalResult = result('MALFORMED_ID');
      return finalResult;
    }

    // Step 2: lookup.
    const certificate = await prisma.certificates.findUnique({ where: { certificate_id: certificateId } });
    if (!certificate) {
      finalResult = result('NOT_FOUND');
      return finalResult;
    }

    // Step 3: current version.
    const version = await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } });
    certificateVersionId = version?.id ?? null;
    if (!version) {
      finalResult = result('NOT_FOUND');
      return finalResult;
    }

    // Step 11 (checked early so REVOKED short-circuits before spending crypto/network
    // work, but still returns authentic:true ): a REVOKED certificate is
    // still cryptographically authentic: it was validly issued and later revoked.
    if (version.status === 'REVOKED') {
      const revocation = await prisma.certificate_revocations.findUnique({ where: { certificate_version_id: version.id } });
      finalResult = result('REVOKED', { certificateId, revokedAt: revocation?.revoked_at ?? null, reasonCode: revocation?.reason_code ?? null });
      return finalResult;
    }

    // Step 4: snapshot + canonical credential reconstruction.
    const snapshot = await prisma.certificate_snapshots.findUnique({ where: { certificate_version_id: version.id } });
    const institution = await prisma.institutions.findUnique({ where: { id: certificate.institution_id } });
    if (!snapshot || !version.credential_hash || !version.signature_bytes) {
      // Not yet through the issuance pipeline (still DRAFT/GENERATING): not a public
      // verification target yet.
      finalResult = result('NOT_FOUND');
      return finalResult;
    }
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
      issuedAt: version.issued_at ? version.issued_at.toISOString() : null,
    });

    // Step 5: historical cryptographic profile (never today's default).
    const profile = await prisma.cryptographic_profiles.findUnique({ where: { id: version.cryptographic_profile_id } });
    if (!profile || profile.hash_algorithm !== 'SHA-256' || profile.signature_encoding !== 'RAW_RS_64') {
      finalResult = result('VERIFICATION_UNAVAILABLE');
      return finalResult;
    }

    // Step 6: recompute credential_hash, compare.
    const recomputedHash = computeCredentialHash(canonicalCredential);
    if (recomputedHash !== version.credential_hash) {
      finalResult = result('TAMPERED', { reason: 'credential_hash_mismatch' });
      return finalResult;
    }

    // Step 7: ECDSA signature verification against the institution's issuer key.
    const issuerKey = await prisma.institution_keys.findUnique({ where: { id: version.issuer_key_id } });
    const publicKeyRaw = pemToRawPublicKey(issuerKey.public_key);
    const digestBuffer = Buffer.from(recomputedHash, 'hex');
    const signatureValid = ecdsaVerify(digestBuffer, Buffer.from(version.signature_bytes), publicKeyRaw);
    if (!signatureValid) {
      finalResult = result('TAMPERED', { reason: 'signature_invalid' });
      return finalResult;
    }

    // Step 8: artifact hash recomputation against the canonical PDF (storage-dependent:
    // distinguishes STORAGE_UNAVAILABLE (fetch failed) from TAMPERED (hash mismatch)).
    const pdfArtifact = await prisma.certificate_artifacts.findFirst({
      where: { certificate_version_id: version.id, artifact_type: 'PDF' },
    });
    if (pdfArtifact) {
      const pdfStorageObject = await prisma.storage_objects.findUnique({ where: { id: pdfArtifact.storage_object_id } });
      let pdfBuffer;
      try {
        pdfBuffer = await filebase.downloadCertificatePdf(pdfStorageObject.bucket, certificate.certificate_id);
      } catch (err) {
        finalResult = result('STORAGE_UNAVAILABLE', { reason: 'filebase_unreachable' });
        return finalResult;
      }
      const recomputedArtifactHash = artifactHash(pdfBuffer);
      if (recomputedArtifactHash !== pdfArtifact.artifact_hash) {
        finalResult = result('TAMPERED', { reason: 'artifact_hash_mismatch' });
        return finalResult;
      }
    }

    // Step 9: blockchain anchor confirmation. Live on-chain query against the configured
    // network (Ethereum Sepolia at present; originally Polygon Amoy), replacing the
    // earlier local mock (mockRegistry.js, since removed).
    const certIdHashHex = `0x${certIdHashBytes(certificate.certificate_id).toString('hex')}`;
    let chainRecord;
    try {
      chainRecord = await registry.getCertificate(certIdHashHex);
    } catch (err) {
      finalResult = result('STORAGE_UNAVAILABLE', { reason: 'blockchain_unreachable' });
      return finalResult;
    }
    if (!chainRecord.confirmed) {
      finalResult = result('BLOCKCHAIN_UNCONFIRMED');
      return finalResult;
    }
    if (chainRecord.credentialHash.toLowerCase() !== `0x${recomputedHash}`.toLowerCase()) {
      finalResult = result('TAMPERED', { reason: 'blockchain_credential_hash_mismatch' });
      return finalResult;
    }

    // Step 10: Merkle proof verification, only if this certificate was part of a bulk
    // batch (merkle_proofs row exists); single-certificate issuance has none.
    const merkleProof = await prisma.merkle_proofs.findFirst({ where: { certificate_version_id: version.id } }).catch(() => null);
    if (merkleProof) {
      const batch = await prisma.merkle_batches.findUnique({ where: { id: merkleProof.batch_id } });
      const proofValid = verifyProof(
        Buffer.from(merkleProof.leaf_hash, 'hex'),
        merkleProof.proof.map((p) => Buffer.from(p, 'hex')),
        Buffer.from(batch.merkle_root, 'hex'),
      );
      if (!proofValid) {
        finalResult = result('TAMPERED', { reason: 'merkle_proof_invalid' });
        return finalResult;
      }
    }

    // Step 11: authoritative status check.
    if (version.status !== 'VALID' && version.status !== 'ISSUED') {
      finalResult = result('VERIFICATION_UNAVAILABLE');
      return finalResult;
    }

    // Step 12: WebP signed URL only for VALID: never for ISSUED-not-yet-VALID.
    let webpUrl;
    if (version.status === 'VALID') {
      const webpArtifact = await prisma.certificate_artifacts.findFirst({
        where: { certificate_version_id: version.id, artifact_type: 'WEBP' },
      });
      if (webpArtifact) {
        const webpStorageObject = await prisma.storage_objects.findUnique({ where: { id: webpArtifact.storage_object_id } });
        try {
          webpUrl = await r2.presignedGetUrl(webpStorageObject.bucket, webpStorageObject.object_key, 900);
        } catch (err) {
          // WebP delivery failure does not invalidate the certificate (R2 is a
          // delivery layer, never the source of truth): omit the URL, not the result.
          webpUrl = undefined;
        }
      }
    }

    // Step 13a: technical proof details, VALID only: surfaces the underlying signature/
    // credential hash/blockchain transaction/Merkle proof/cryptographic profile (not an
    // invented field set). None of this is private: it's the same on-chain/public-proof
    // data steps 6-10 above already computed and checked, simply not previously returned
    // to any caller. registry.getCertificate (step 9) only reads current on-chain
    // state, not the historical anchor transaction's hash/block; those live in the
    // already-populated blockchain_transactions row from anchor time, one extra local
    // DB read, no extra network call.
    let technicalDetails;
    if (version.status === 'VALID') {
      const anchorTx = await prisma.blockchain_transactions.findFirst({
        where: { certificate_version_id: version.id, transaction_type: 'CERTIFICATE_ANCHOR', status: 'CONFIRMED' },
      });
      technicalDetails = {
        network: anchorTx?.network ?? null,
        contractAddress: anchorTx?.contract_address ?? null,
        blockchainTransactionHash: anchorTx?.transaction_hash ?? null,
        blockNumber: anchorTx?.block_number ?? null,
        credentialHash: version.credential_hash,
        signatureAlgorithm: profile.signature_algorithm,
        signatureEncoding: profile.signature_encoding,
        curve: profile.curve,
        cryptographicProfile: profile.profile_id,
        merkleVerified: Boolean(merkleProof),
      };
    }

    // Step 13b: standardized result. Public response NEVER includes phone/email/
    // student_identifier/raw academic record/VC/VP/ZKP witnesses.
    const passingButNotYetValid = internal.selfVerification && version.status === 'ISSUED';
    finalResult = result(version.status === 'VALID' ? 'VALID' : passingButNotYetValid ? 'ISSUED' : 'VERIFICATION_UNAVAILABLE', {
      certificateId: certificate.certificate_id,
      institutionName: institution.name,
      studentName: snapshot.student_name,
      qualification: snapshot.qualification,
      course: snapshot.course,
      issuedAt: version.issued_at,
      ...(webpUrl ? { webpUrl } : {}),
      ...(technicalDetails ? { technicalDetails } : {}),
    });
    return finalResult;
  } catch (err) {
    console.error('verifyCertificate internal error:', err);
    finalResult = result('INTERNAL_ERROR');
    return finalResult;
  } finally {
    await prisma.verification_logs.create({
      data: {
        certificate_version_id: certificateVersionId,
        verification_type: verificationType,
        requester_type: req?.auth?.role || null,
        requester_id: req?.auth?.userId || null,
        result: finalResult ? finalResult.authentic : false,
        result_code: finalResult ? finalResult.status : 'INTERNAL_ERROR',
        request_id: req?.requestId || crypto.randomUUID(),
      },
    }).catch((logErr) => console.error('Failed to write verification_logs row:', logErr));
  }
}

module.exports = { verifyCertificate };
