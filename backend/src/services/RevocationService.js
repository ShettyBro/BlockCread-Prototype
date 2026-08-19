const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const { certIdHashBytes } = require('../lib/crypto/hash');
const registry = require('../lib/blockchain/registry');
const GCService = require('./GCService');
const AppError = require('../utils/AppError');
const { mapDbConstraintError } = require('../utils/dbError');

const REVOCABLE_STATUSES = ['ISSUED', 'VALID'];
const GC_WINDOW_MS = 48 * 60 * 60 * 1000; // SRS §28/§69.4: gc_after = revoked_at + 48h (DB CHECK also enforces this)

// SRS §73.6 (FROZEN): revocation is permanent — no un-revoke exists anywhere in this
// codebase. INSTITUTION_ADMIN only.
async function revokeCertificate(institutionId, certificateId, { reasonCode, reasonText }, actorUserId, req) {
  if (!reasonCode) {
    throw new AppError('VALIDATION_ERROR', 'reasonCode is required.', 400);
  }
  if (!reasonText || !reasonText.trim()) {
    throw new AppError('VALIDATION_ERROR', 'reasonText is required — explain why this certificate is being revoked.', 400);
  }

  const certificate = await prisma.certificates.findFirst({
    where: { certificate_id: certificateId, institution_id: institutionId },
  });
  if (!certificate) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate not found.', 404);
  }

  const version = await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } });
  if (!version || !REVOCABLE_STATUSES.includes(version.status)) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Certificate cannot be revoked from its current status (${version?.status ?? 'unknown'}).`,
      400,
    );
  }

  const revokedAt = new Date();
  const gcAfter = new Date(revokedAt.getTime() + GC_WINDOW_MS);

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      await tx.certificate_versions.update({ where: { id: version.id }, data: { status: 'REVOKED', revoked_at: revokedAt } });

      const revocation = await tx.certificate_revocations.create({
        data: {
          certificate_version_id: version.id,
          reason_code: reasonCode,
          reason_text: reasonText || null,
          revoked_by: actorUserId,
          revoked_at: revokedAt,
          gc_after: gcAfter,
        },
      });

      await recordAudit(
        {
          actorType: 'INSTITUTION_USER',
          actorId: actorUserId,
          institutionId,
          action: 'CERTIFICATE_REVOKED',
          entityType: 'certificates',
          entityId: certificate.id,
          newValue: { certificateId, reasonCode, gcAfter },
          req,
        },
        tx,
      );

      return revocation;
    });
  } catch (err) {
    // Found via live testing: an invalid reasonCode (not one of the frozen
    // revocation_reason_code enum values) previously reached this point unhandled and
    // produced an opaque 500 — this function never called mapDbConstraintError at all.
    const mapped = mapDbConstraintError(err, 'Invalid reasonCode or revocation request.');
    if (mapped) throw mapped;
    throw err;
  }

  // §17.2: public WebP display is disabled immediately on revocation because
  // VerificationService already gates WebP delivery on status === 'VALID' — no separate
  // storage_objects mutation needed for that. §90 (M10): schedule the actual deletion of
  // the IPFS PDF, R2 WebP, and any VC/VP/ZKP caches for gc_after = revoked_at + 48h.
  await GCService.scheduleRevocationCleanup(version.id, revokedAt);

  // SRS §92.2 (M7): only anchored certificates (blockchain_certificate_records exists)
  // have anything to revoke on-chain. A certificate that was never anchored (e.g. the
  // blockchain step failed and was never retried) has nothing to revoke there.
  const chainRecord = await prisma.blockchain_certificate_records.findUnique({
    where: { certificate_version_id: version.id },
  });
  if (chainRecord) {
    await revokeOnChain(institutionId, certificate, version, chainRecord, revokedAt);
  }

  return {
    certificateId,
    status: 'REVOKED',
    revokedAt,
    gcAfter: result.gc_after,
    reasonCode,
  };
}

async function revokeOnChain(institutionId, certificate, version, chainRecord, revokedAt) {
  const certificateIdHashHex = `0x${certIdHashBytes(certificate.certificate_id).toString('hex')}`;
  const revokedAtUnix = Math.floor(revokedAt.getTime() / 1000);

  const txRow = await prisma.blockchain_transactions.create({
    data: {
      institution_id: institutionId,
      certificate_version_id: version.id,
      network: registry.getNetworkEnumValue(),
      contract_address: process.env.POLYGON_CONTRACT_ADDRESS,
      transaction_type: 'CERTIFICATE_REVOCATION',
      status: 'PENDING',
      submitted_at: new Date(),
    },
  });

  try {
    const result = await registry.revokeCertificate(certificateIdHashHex, revokedAtUnix);
    await prisma.$transaction([
      prisma.blockchain_transactions.update({
        where: { id: txRow.id },
        data: { status: 'CONFIRMED', transaction_hash: result.txHash, block_number: result.blockNumber, confirmed_at: new Date(), confirmations: 1 },
      }),
      prisma.blockchain_certificate_records.update({
        where: { id: chainRecord.id },
        data: { blockchain_revocation_status: 'CONFIRMED', revoked_at: revokedAt, revocation_transaction_id: txRow.id },
      }),
    ]);
  } catch (err) {
    // On-chain revocation failing does not undo the already-committed PostgreSQL
    // revocation (revocation is permanent regardless) — it's recorded as a
    // FAILED blockchain_transactions row for operator follow-up, not surfaced as an
    // error to the caller (the certificate IS revoked; the chain write can be retried
    // out-of-band).
    await prisma.$transaction([
      prisma.blockchain_transactions.update({
        where: { id: txRow.id },
        data: { status: 'FAILED', error_message: String(err.message || err).slice(0, 2000) },
      }),
      prisma.blockchain_certificate_records.update({
        where: { id: chainRecord.id },
        data: { blockchain_revocation_status: 'FAILED' },
      }),
    ]);
  }
}

module.exports = { revokeCertificate };
