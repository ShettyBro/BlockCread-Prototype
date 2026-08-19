const express = require('express');

const prisma = require('../lib/prisma');
const VCService = require('../services/VCService');
const VPService = require('../services/VPService');
const VerificationService = require('../services/VerificationService');
const ZKPService = require('../services/ZKPService');
const { requireApiClientScope } = require('../middleware/apiClientAuth');
const { createPartnerRateLimit } = require('../middleware/partnerRateLimit');
const { sendSuccess } = require('../utils/response');
const AppError = require('../utils/AppError');

const router = express.Router();

// Budgets per API client. /zkp is far tighter than the others — real PLONK proof
// generation measured 30-90s of CPU time live (ZKPService.js), so 10/5min bounds the
// worst case to roughly one proof running at a time per client rather than a queue an
// abusive/compromised client could pile onto indefinitely. /vc and /vp are fast,
// synchronous DB-backed operations — 60/min matches the public verification endpoint's
// own per-IP budget (verificationRateLimit.js).
const verificationLimit = createPartnerRateLimit('partner-verification', 60 * 1000, 60);
const vcLimit = createPartnerRateLimit('partner-vc', 60 * 1000, 60);
const vpLimit = createPartnerRateLimit('partner-vp', 60 * 1000, 60);
const zkpLimit = createPartnerRateLimit('partner-zkp', 5 * 60 * 1000, 10);

// SRS §87.8 (partner APIs), §97.6: every partner endpoint requires an already-GRANTED
// consent_records row for (studentId, this API client) whose approved set covers what's
// requested — never widened. HOW that consent_records row first gets GRANTED for an
// API-client-initiated (as opposed to recruiter-initiated) relationship is not specified
// anywhere in the SRS's exact M8 route list (§76.4 only describes the recruiter flow) —
// a known open gap. These endpoints correctly enforce the invariant once a consent
// record exists; they do not invent the missing grant mechanism.
async function requireGrantedConsent(studentId, apiClientId) {
  const consent = await prisma.consent_records.findFirst({
    where: { student_id: studentId, api_client_id: apiClientId, status: 'GRANTED' },
    orderBy: { granted_at: 'desc' },
  });
  if (!consent) {
    // No internal repo/doc reference in this message — it's returned directly to
    // external partner API callers, who have no access to this repository.
    throw new AppError('CONSENT_REQUIRED', 'No granted consent exists for this student and API client.', 403);
  }
  return consent;
}

// SRS §87.11: "Issuance, bulk issuance, partner VC/VP/ZKP requests and other explicitly
// marked mutations accept" an Idempotency-Key header, "a repeated key returns the
// original operation result instead of creating duplicate logical operations." These
// three routes are synchronous (no queued job the way certificate issuance uses), so
// there's no natural row to key this off of the way CertificateService/BulkIssuanceService
// do — reusing the existing `background_jobs` table (with the already-present
// VC_GENERATION/VP_GENERATION/ZKP_GENERATION job_type enum values and the
// `uq_background_job_idempotency_global` unique index, both already in the schema for
// exactly the institution_id-IS-NULL case) as a plain idempotency-record store avoids a
// schema change (the project's locked rule against editing the frozen schema file) —
// job_type is restricted to
// ('CERTIFICATE_ISSUANCE','BULK_CERTIFICATE_ISSUANCE','GARBAGE_COLLECTION') in
// jobProcessor.js's own claim query, so a row created here in COMPLETED status is never
// picked up by the background processor.
async function checkPartnerIdempotency(jobType, idempotencyKey, fingerprint) {
  if (!idempotencyKey) return null;
  const existing = await prisma.background_jobs.findFirst({
    where: { job_type: jobType, institution_id: null, idempotency_key: idempotencyKey },
  });
  if (!existing) return null;

  // apiClientId is part of the fingerprint specifically so one API client can never read
  // back another client's cached VC/VP/ZKP result by guessing/reusing a key string.
  const original = existing.payload || {};
  const sameRequest = JSON.stringify(original.fingerprint) === JSON.stringify(fingerprint);
  if (!sameRequest) {
    throw new AppError('IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different request.', 409);
  }
  return existing.result;
}

async function savePartnerIdempotency(jobType, idempotencyKey, fingerprint, result) {
  if (!idempotencyKey) return;
  await prisma.background_jobs.create({
    data: {
      job_type: jobType,
      idempotency_key: idempotencyKey,
      status: 'COMPLETED',
      institution_id: null,
      payload: { fingerprint },
      result,
    },
  });
}

async function currentValidCertificate(studentId) {
  const certificate = await prisma.certificates.findFirst({ where: { student_id: studentId } });
  if (!certificate?.current_version_id) {
    throw new AppError('RESOURCE_NOT_FOUND', 'No certificate found for this student.', 404);
  }
  const version = await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } });
  if (version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version.status}).`, 400);
  }
  return { certificate, version };
}

router.post('/verification', requireApiClientScope('READ_CERTIFICATE_STATUS'), verificationLimit, async (req, res, next) => {
  try {
    const { certificateId } = req.body || {};
    if (!certificateId) {
      throw new AppError('VALIDATION_ERROR', 'certificateId is required.', 400);
    }
    sendSuccess(res, await VerificationService.verifyCertificate(certificateId, 'API', req));
  } catch (err) {
    next(err);
  }
});

router.post('/vc', requireApiClientScope('REQUEST_VERIFIABLE_CREDENTIAL'), vcLimit, async (req, res, next) => {
  try {
    const { studentId, claims } = req.body || {};
    if (!studentId || !Array.isArray(claims) || claims.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'studentId and at least one claims entry are required.', 400);
    }
    const idempotencyKey = req.headers['idempotency-key'];
    const fingerprint = { apiClientId: req.apiClient.id, studentId, claims };
    const cached = await checkPartnerIdempotency('VC_GENERATION', idempotencyKey, fingerprint);
    if (cached) {
      sendSuccess(res, cached);
      return;
    }

    const consent = await requireGrantedConsent(studentId, req.apiClient.id);
    const allowedClaims = claims.filter((c) => consent.approved_claims.includes(c));
    if (allowedClaims.length === 0) {
      throw new AppError('VC_NOT_AUTHORIZED', 'None of the requested claims are approved by student consent.', 403);
    }
    const { certificate } = await currentValidCertificate(studentId);
    const vc = await VCService.getOrGenerateVC(certificate.current_version_id, allowedClaims, certificate.institution_id);
    await savePartnerIdempotency('VC_GENERATION', idempotencyKey, fingerprint, vc);
    sendSuccess(res, vc);
  } catch (err) {
    next(err);
  }
});

// Single-call VP flow (SRS §87.8 lists only this one endpoint, no separate
// challenge-issuance route): the challenge is generated, the VP is built and signed,
// and the challenge is atomically consumed all within this one request/response cycle,
// matching §76.3's "on-demand, short-lived" VP description.
router.post('/vp', requireApiClientScope('REQUEST_VERIFIABLE_PRESENTATION'), vpLimit, async (req, res, next) => {
  try {
    const { studentId, domain, claims } = req.body || {};
    if (!studentId || !domain || !Array.isArray(claims) || claims.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'studentId, domain, and at least one claims entry are required.', 400);
    }
    const idempotencyKey = req.headers['idempotency-key'];
    const fingerprint = { apiClientId: req.apiClient.id, studentId, domain, claims };
    const cached = await checkPartnerIdempotency('VP_GENERATION', idempotencyKey, fingerprint);
    if (cached) {
      sendSuccess(res, cached);
      return;
    }

    const consent = await requireGrantedConsent(studentId, req.apiClient.id);
    const allowedClaims = claims.filter((c) => consent.approved_claims.includes(c));
    if (allowedClaims.length === 0) {
      throw new AppError('VP_NOT_AUTHORIZED', 'None of the requested claims are approved by student consent.', 403);
    }
    const { certificate } = await currentValidCertificate(studentId);

    const { verificationChallengeId, challenge } = await VPService.issueChallenge(
      req.apiClient.id,
      studentId,
      certificate.current_version_id,
      domain,
    );
    const vpRequest = await VPService.createVPRequest(
      req.apiClient.id,
      studentId,
      certificate.current_version_id,
      verificationChallengeId,
      challenge,
      domain,
      ['REQUEST_VERIFIABLE_PRESENTATION'],
      consent.id,
    );
    const vp = await VPService.finalizeVPRequest(vpRequest.id, allowedClaims);
    await savePartnerIdempotency('VP_GENERATION', idempotencyKey, fingerprint, vp);
    sendSuccess(res, vp);
  } catch (err) {
    next(err);
  }
});

// SRS §85: real PLONK proof generation, synchronous within the request rather than a
// queued job (no polling endpoint exists in SRS §87's exact list; measured 30-90s live).
// `statement` carries only PUBLIC values (the threshold/expected value being proven
// against) — the actual private claim value is re-derived server-side from the
// certificate's own source academic record, never accepted from the caller (that would
// defeat the purpose of the proof).
router.post('/zkp', requireApiClientScope('REQUEST_ZKP_PROOF'), zkpLimit, async (req, res, next) => {
  try {
    const { studentId, circuitIdentifier, statement } = req.body || {};
    if (!studentId || !circuitIdentifier || !statement) {
      throw new AppError('VALIDATION_ERROR', 'studentId, circuitIdentifier, and statement are required.', 400);
    }
    const idempotencyKey = req.headers['idempotency-key'];
    const fingerprint = { apiClientId: req.apiClient.id, studentId, circuitIdentifier, statement };
    const cached = await checkPartnerIdempotency('ZKP_GENERATION', idempotencyKey, fingerprint);
    if (cached) {
      sendSuccess(res, cached);
      return;
    }

    const consent = await requireGrantedConsent(studentId, req.apiClient.id);
    const { certificate } = await currentValidCertificate(studentId);
    const result = await ZKPService.generateAndVerifyProof(certificate.current_version_id, circuitIdentifier, statement, {
      requesterType: 'API_CLIENT',
      requesterId: req.apiClient.id,
      consentRecordId: consent.id,
    });
    await savePartnerIdempotency('ZKP_GENERATION', idempotencyKey, fingerprint, result);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
