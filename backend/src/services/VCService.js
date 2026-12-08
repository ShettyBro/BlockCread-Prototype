/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { canonicalBytes } = require('../lib/crypto/jcs');
const { multibaseEncode } = require('../lib/crypto/multibase');
const KeyService = require('./KeyService');
const r2 = require('../lib/storage/r2');
const AppError = require('../utils/AppError');

// Signs with the institution's native ECDSA key (the credential issuer), never the
// platform VP key (that's VPService only).
//
// CAVEAT: the ecdsa-jcs-2019 cryptosuite is a real external W3C Data Integrity spec.
// This implements a best-effort reading of its structure (JCS-canonicalize the
// proof-options object and the document separately, hash each with SHA-256, concatenate,
// hash once more to get a signable 32-byte digest, then sign with the already-verified
// native ECDSA primitives), but it is NOT cross-checked against an official W3C test
// vector the way the native BC-CRED-V1 profile was (independently verified against the
// OpenSSL CLI): no such vector was reliably obtainable in this environment. Treat the
// exact byte-level proof construction as unverified against the reference
// implementation until checked.
const VC_CONTEXT = ['https://www.w3.org/ns/credentials/v2'];
const VC_TYPE = ['VerifiableCredential', 'BlockCredAcademicCredential'];

function apiDomain() {
  const origins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  return origins[0] || 'https://blockcred.example';
}

// field_key -> the snapshot column it reads from. Only fields with allowed_for_vc=true
// (per the seeded credential_field_definitions) are ever offered here.
function claimValue(fieldKey, ctx) {
  const { snapshot, certificate, institution, version } = ctx;
  switch (fieldKey) {
    case 'STUDENT_NAME': return snapshot.student_name;
    case 'STUDENT_IDENTIFIER': return snapshot.student_identifier;
    case 'QUALIFICATION': return snapshot.qualification;
    case 'COURSE': return snapshot.course;
    case 'SPECIALIZATION': return snapshot.specialization;
    case 'SEMESTER': return snapshot.semester;
    case 'CGPA': return snapshot.cgpa !== null ? Number(snapshot.cgpa) : null;
    case 'BACKLOGS': return snapshot.backlogs;
    case 'GRADUATION_YEAR': return snapshot.graduation_year;
    case 'INSTITUTION_NAME': return institution.name;
    case 'ISSUE_DATE': return version.issued_at ? version.issued_at.toISOString() : null;
    case 'CERTIFICATE_ID': return certificate.certificate_id;
    default: return undefined; // EMAIL/PHONE/ACADEMIC_YEAR are not on certificate_snapshots
  }
}

async function signDataIntegrityProof(documentWithoutProof, proofConfig, institutionId) {
  const proofConfigHash = crypto.createHash('sha256').update(canonicalBytes(proofConfig)).digest();
  const documentHash = crypto.createHash('sha256').update(canonicalBytes(documentWithoutProof)).digest();
  const signingDigest = crypto.createHash('sha256').update(Buffer.concat([proofConfigHash, documentHash])).digest();
  const { signature } = await KeyService.loadAndSign(institutionId, signingDigest);
  return multibaseEncode(signature);
}

// allowedClaims: array of field_key strings the caller is authorized to see (already
// intersected with student consent / credential_permissions upstream: this function
// does not itself re-derive authorization, only renders + signs what it's given).
async function generateVC(certificateVersionId, allowedClaims) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  if (!version) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate version not found.', 404);
  }
  // VC/VP/ZKP requests always check current status before release; cached
  // material cannot override current revocation state, checked again below at
  // read/cache-hit time by the caller, not just here at generation time.
  if (version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version.status}).`, 400);
  }

  const certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id } });
  const institution = await prisma.institutions.findUnique({ where: { id: certificate.institution_id } });
  const student = await prisma.students.findUnique({ where: { id: certificate.student_id } });
  const snapshot = await prisma.certificate_snapshots.findUnique({ where: { certificate_version_id: version.id } });
  const issuerKey = await prisma.institution_keys.findUnique({ where: { id: version.issuer_key_id } });

  const fieldDefs = await prisma.credential_field_definitions.findMany({
    where: { field_key: { in: allowedClaims }, status: 'ACTIVE', allowed_for_vc: true },
  });
  const permittedKeys = new Set(fieldDefs.map((f) => f.field_key));

  const ctx = { snapshot, certificate, institution, version };
  const credentialSubject = { id: `urn:uuid:${student.id}` };
  for (const key of allowedClaims) {
    if (!permittedKeys.has(key)) continue;
    const value = claimValue(key, ctx);
    if (value !== undefined && value !== null) {
      credentialSubject[key.toLowerCase()] = value;
    }
  }

  const domain = apiDomain();
  const createdAt = new Date().toISOString();
  const documentWithoutProof = {
    '@context': VC_CONTEXT,
    type: VC_TYPE,
    id: `${domain}/api/v1/credentials/${certificate.certificate_id}`,
    issuer: `${domain}/api/v1/issuers/${institution.id}`,
    validFrom: version.issued_at ? version.issued_at.toISOString() : createdAt,
    credentialSubject,
    credentialStatus: {
      id: `${domain}/api/v1/credentials/${certificate.certificate_id}/status`,
      type: 'BlockCredCredentialStatus',
    },
  };

  const proofConfig = {
    type: 'DataIntegrityProof',
    cryptosuite: 'ecdsa-jcs-2019',
    created: createdAt,
    verificationMethod: `${domain}/api/v1/issuers/${institution.id}/keys/${issuerKey.key_id}`,
    proofPurpose: 'assertionMethod',
  };

  const proofValue = await signDataIntegrityProof(documentWithoutProof, proofConfig, institution.id);

  return { ...documentWithoutProof, proof: { ...proofConfig, proofValue } };
}

// VC cache TTL 3 hours, keyed by vc:v1:{cert_version_id}:{claim_set_hash} (a stable
// hash of the sorted allowedClaims set, since not every caller has a
// credential_permissions row; there's a still-open gap on the API-partner consent
// flow). Every cache read still re-checks certificate_versions.status before
// returning: never skip the status check on a cache hit.
function cacheKey(certificateVersionId, allowedClaims) {
  const claimSetHash = crypto.createHash('sha256').update([...allowedClaims].sort().join(',')).digest('hex').slice(0, 16);
  return `vc/v1/${certificateVersionId}/${claimSetHash}.json`;
}

async function getOrGenerateVC(certificateVersionId, allowedClaims, institutionId) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  if (!version || version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version?.status ?? 'unknown'}).`, 400);
  }

  const key = cacheKey(certificateVersionId, allowedClaims);
  const cached = await prisma.storage_objects.findFirst({
    where: {
      provider: 'CLOUDFLARE_R2',
      object_kind: 'VC_CACHE',
      bucket: process.env.R2_BUCKET,
      object_key: key,
      status: 'ACTIVE',
      created_at: { gt: new Date(Date.now() - 3 * 60 * 60 * 1000) },
    },
  });
  if (cached) {
    try {
      const url = await r2.presignedGetUrl(process.env.R2_BUCKET, key, 60);
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch {
      // fall through to regenerate on any cache-read failure
    }
  }

  const vc = await generateVC(certificateVersionId, allowedClaims);
  const buffer = Buffer.from(JSON.stringify(vc), 'utf8');
  await r2.upload(process.env.R2_BUCKET, key, buffer, 'application/json');
  // upsert, not create: an expired-but-not-yet-garbage-collected cache row at the same
  // (provider, bucket, object_key) would otherwise violate that unique constraint.
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  await prisma.storage_objects.upsert({
    where: { provider_bucket_object_key: { provider: 'CLOUDFLARE_R2', bucket: process.env.R2_BUCKET, object_key: key } },
    create: {
      institution_id: institutionId,
      provider: 'CLOUDFLARE_R2',
      object_kind: 'VC_CACHE',
      bucket: process.env.R2_BUCKET,
      object_key: key,
      content_type: 'application/json',
      size_bytes: buffer.length,
      sha256,
      status: 'ACTIVE',
    },
    update: { size_bytes: buffer.length, sha256, status: 'ACTIVE', created_at: new Date() },
  });
  return vc;
}

module.exports = { generateVC, getOrGenerateVC };
