/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const VerificationService = require('./VerificationService');

// Called by the issuance job processor after artifact upload.
// Transient failure (network/storage) -> increment self_verification_attempts, retry up
// to 3; integrity failure (hash/signature/artifact mismatch) -> certificate_versions.
// status = 'FAILED' immediately, no retry, never reaches VALID.
const TRANSIENT_STATUSES = new Set(['STORAGE_UNAVAILABLE', 'BLOCKCHAIN_UNCONFIRMED', 'VERIFICATION_UNAVAILABLE', 'INTERNAL_ERROR']);
const INTEGRITY_FAILURE_STATUSES = new Set(['TAMPERED']);
const MAX_SELF_VERIFICATION_ATTEMPTS = 3;

// Thrown to jobProcessor so it's classified as a non-retryable integrity failure
// (jobProcessor checks err.integrityFailure === true).
class SelfVerificationIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.integrityFailure = true;
  }
}

async function selfVerify(certificateVersionId) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  const certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id } });

  const outcome = await VerificationService.verifyCertificate(certificate.certificate_id, 'API', {}, { selfVerification: true });

  if (outcome.status === 'VALID' || outcome.status === 'ISSUED') {
    await prisma.certificate_versions.update({
      where: { id: version.id },
      data: { status: 'VALID', self_verified_at: new Date(), self_verification_status: 'VALID' },
    });
    return { status: 'VALID' };
  }

  if (INTEGRITY_FAILURE_STATUSES.has(outcome.status)) {
    await prisma.certificate_versions.update({
      where: { id: version.id },
      data: { status: 'FAILED', self_verification_status: outcome.status, self_verification_error_code: outcome.status },
    });
    throw new SelfVerificationIntegrityError(`Self-verification integrity failure: ${outcome.status}`);
  }

  if (TRANSIENT_STATUSES.has(outcome.status)) {
    const attempts = version.self_verification_attempts + 1;
    if (attempts >= MAX_SELF_VERIFICATION_ATTEMPTS) {
      await prisma.certificate_versions.update({
        where: { id: version.id },
        data: {
          status: 'FAILED',
          self_verification_attempts: attempts,
          self_verification_status: outcome.status,
          self_verification_error_code: outcome.status,
        },
      });
      throw new SelfVerificationIntegrityError(`Self-verification exhausted ${MAX_SELF_VERIFICATION_ATTEMPTS} transient-failure retries: ${outcome.status}`);
    }
    await prisma.certificate_versions.update({
      where: { id: version.id },
      data: { self_verification_attempts: attempts, self_verification_status: outcome.status },
    });
    const err = new Error(`Self-verification transient failure (attempt ${attempts}/${MAX_SELF_VERIFICATION_ATTEMPTS}): ${outcome.status}`);
    throw err; // no integrityFailure flag -> jobProcessor treats as retryable
  }

  // NOT_FOUND/MALFORMED_ID should be structurally impossible immediately after issuance;
  // treat defensively as an integrity failure rather than looping forever.
  await prisma.certificate_versions.update({
    where: { id: version.id },
    data: { status: 'FAILED', self_verification_status: outcome.status },
  });
  throw new SelfVerificationIntegrityError(`Self-verification unexpected result: ${outcome.status}`);
}

module.exports = { selfVerify, SelfVerificationIntegrityError };
