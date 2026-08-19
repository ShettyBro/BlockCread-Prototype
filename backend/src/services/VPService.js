const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { canonicalBytes } = require('../lib/crypto/jcs');
const { multibaseEncode } = require('../lib/crypto/multibase');
const { sign: ecdsaSign } = require('../lib/crypto/ecdsa');
const { pemToRawPrivateScalar } = require('../lib/keyCrypto');
const { loadOrCreateVPKey, VP_KEY_ID } = require('../lib/vpKey');
const VCService = require('./VCService');
const r2 = require('../lib/storage/r2');
const AppError = require('../utils/AppError');

// SRS §86.2/§86.3/§97.7 (FROZEN): managed-holder VP, challenge-bound, 15-min TTL,
// signed with the platform VP key rather than any institution key. Same ecdsa-jcs-2019
// caveat as VCService.js applies here too.
const CHALLENGE_TTL_MS = 15 * 60 * 1000;
// trg_validate_vp_context (DB trigger) rejects vp_requests.expires_at whenever it exceeds
// the *database server's own* NOW() + 15 minutes at INSERT time. Computing expiresAt from
// this application's Date.now() and persisting that same value is therefore only safe if
// it lands comfortably under that DB-side boundary — any clock skew between the app host
// and the database (routine even for well-synced NTP clocks, let alone a locally-run app
// against a remote Neon instance) can otherwise make a genuinely fresh, correctly-issued
// challenge spuriously rejected the moment it's used, since both timestamps are computed
// independently, moments apart, right at the 15-minute boundary. A conservative safety
// margin avoids the whole class of skew/latency-dependent flakiness (found via live
// testing — trust but verify the DB clock, not just the application's own).
const CHALLENGE_SAFETY_MARGIN_MS = 30 * 1000;

function apiDomain() {
  const origins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  return origins[0] || 'https://blockcred.example';
}

// SRS §86.3: challenges are one-time, random, at least 32 characters, stored hashed.
// The raw challenge is returned to the caller exactly once — only the hash persists.
async function issueChallenge(apiClientId, studentId, credentialVersionId, domain) {
  if (!domain) {
    throw new AppError('VALIDATION_ERROR', 'domain is required.', 400);
  }
  const challenge = crypto.randomBytes(32).toString('base64url'); // 43 chars, well over the 32-char minimum
  const challengeHash = crypto.createHash('sha256').update(challenge, 'utf8').digest('hex');
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS - CHALLENGE_SAFETY_MARGIN_MS);

  const row = await prisma.verification_challenges.create({
    data: {
      api_client_id: apiClientId,
      student_id: studentId,
      credential_version_id: credentialVersionId,
      challenge_hash: challengeHash,
      domain,
      expires_at: expiresAt,
    },
  });

  return { verificationChallengeId: row.id, challenge, domain, expiresAt };
}

// consentRecordId must reference an existing GRANTED consent_records row whose
// approved_scopes already cover every entry in requestedScopes (trg_validate_vp_scope_request
// enforces this — SRS §97.6's requested_scopes ⊆ approved_scopes ⊆ api_client_granted_scopes
// chain). There's still an open gap on how that consent record itself gets created for
// an API-client (as opposed to the fully-specified recruiter flow).
async function createVPRequest(
  apiClientId,
  studentId,
  credentialVersionId,
  verificationChallengeId,
  challenge,
  domain,
  requestedScopes,
  consentRecordId,
) {
  const challengeRow = await prisma.verification_challenges.findUnique({ where: { id: verificationChallengeId } });
  if (!challengeRow) {
    throw new AppError('VALIDATION_ERROR', 'Unknown verification challenge.', 400);
  }

  return prisma.vp_requests.create({
    data: {
      api_client_id: apiClientId,
      student_id: studentId,
      credential_version_id: credentialVersionId,
      consent_record_id: consentRecordId || null,
      verification_challenge_id: verificationChallengeId,
      challenge,
      domain,
      requested_scopes: requestedScopes || [],
      status: 'REQUESTED',
      expires_at: challengeRow.expires_at,
    },
  });
}

async function buildVPDocument(vpRequest, allowedClaims) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: vpRequest.credential_version_id } });
  if (!version || version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version?.status ?? 'unknown'}).`, 400);
  }
  const student = await prisma.students.findUnique({ where: { id: vpRequest.student_id } });
  const vc = await VCService.generateVC(vpRequest.credential_version_id, allowedClaims);

  const domain = apiDomain();
  const createdAt = new Date().toISOString();
  const documentWithoutProof = {
    '@context': ['https://www.w3.org/ns/credentials/v2'],
    type: ['VerifiablePresentation'],
    holder: `urn:uuid:${student.id}`,
    verifiableCredential: [vc],
  };

  const { keyId, privateKeyPem } = loadOrCreateVPKey();
  const proofConfig = {
    type: 'DataIntegrityProof',
    cryptosuite: 'ecdsa-jcs-2019',
    created: createdAt,
    verificationMethod: `${domain}/api/v1/presentation-keys/${keyId}`,
    proofPurpose: 'authentication',
    challenge: vpRequest.challenge,
    domain: vpRequest.domain,
  };

  const proofConfigHash = crypto.createHash('sha256').update(canonicalBytes(proofConfig)).digest();
  const documentHash = crypto.createHash('sha256').update(canonicalBytes(documentWithoutProof)).digest();
  const signingDigest = crypto.createHash('sha256').update(Buffer.concat([proofConfigHash, documentHash])).digest();
  const signature = ecdsaSign(signingDigest, pemToRawPrivateScalar(privateKeyPem));
  const proofValue = multibaseEncode(signature);

  return { ...documentWithoutProof, proof: { ...proofConfig, proofValue } };
}

// SRS §97.7 (FROZEN anti-replay contract): the challenge is consumed atomically only when
// this transaction commits, via the AFTER UPDATE trigger trg_consume_vp_challenge_once —
// NOT by any application-level check beforehand. If two callers race to finalize VP
// requests sharing the same verification_challenge_id, the trigger's
// `UPDATE ... WHERE consumed_at IS NULL` guarantees at most one UPDATE affects a row,
// and the loser's transaction is rolled back by the RAISE EXCEPTION — never a
// check-then-act race at the application layer.
async function finalizeVPRequest(vpRequestId, allowedClaims) {
  const vpRequest = await prisma.vp_requests.findUnique({ where: { id: vpRequestId } });
  if (!vpRequest) {
    throw new AppError('RESOURCE_NOT_FOUND', 'VP request not found.', 404);
  }
  if (vpRequest.status !== 'REQUESTED') {
    throw new AppError('VALIDATION_ERROR', `VP request is not in a finalizable state (status: ${vpRequest.status}).`, 400);
  }

  const vp = await buildVPDocument(vpRequest, allowedClaims);
  const buffer = Buffer.from(JSON.stringify(vp), 'utf8');
  const objectKey = `vp/v1/${vpRequest.id}.json`;
  await r2.upload(process.env.R2_BUCKET, objectKey, buffer, 'application/json');

  const client = await prisma.api_clients.findUnique({ where: { id: vpRequest.api_client_id } });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.vp_requests.update({
        where: { id: vpRequest.id },
        data: { status: 'READY', response_reference: objectKey },
      });
    });
  } catch (err) {
    // The challenge was already consumed (or expired) by a concurrent/earlier attempt —
    // this specific VP request loses the race. The R2 object we just uploaded is orphaned
    // (harmless: VP_CACHE objects are never treated as source of truth, and R2 is
    // delivery-layer only per §6.4A) but never referenced by any READY/VERIFIED row.
    await r2.deleteObject(process.env.R2_BUCKET, objectKey).catch(() => {});
    throw err;
  }

  await prisma.storage_objects.create({
    data: {
      institution_id: client.institution_id || (await resolveFallbackInstitutionId(vpRequest)),
      provider: 'CLOUDFLARE_R2',
      object_kind: 'VP_CACHE',
      bucket: process.env.R2_BUCKET,
      object_key: objectKey,
      content_type: 'application/json',
      size_bytes: buffer.length,
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
      status: 'ACTIVE',
    },
  }).catch(() => {}); // best-effort catalog row; the R2 object + vp_requests.response_reference are authoritative

  return vp;
}

// storage_objects.institution_id is NOT NULL, but a GLOBAL_PLATFORM-scoped API client has
// no institution_id of its own — falls back to the certificate's issuing institution
// (the only institution meaningfully "associated" with this VP's content).
async function resolveFallbackInstitutionId(vpRequest) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: vpRequest.credential_version_id } });
  const certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id } });
  return certificate.institution_id;
}

module.exports = { issueChallenge, createVPRequest, finalizeVPRequest };
