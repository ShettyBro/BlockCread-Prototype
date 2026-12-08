/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const filebase = require('../lib/storage/filebase');
const r2 = require('../lib/storage/r2');

// Idempotent, retry-safe garbage collection for all 8 cleanup targets. NEVER touches
// blockchain_certificate_records, blockchain_transactions, or PostgreSQL
// certificate/revocation history: this file has no code path that deletes rows from
// those tables or from certificates/certificate_versions/certificate_revocations.
const GC_WINDOW_MS = 48 * 60 * 60 * 1000; // revocation-triggered cleanup
const SHARED_PAYLOAD_WINDOW_MS = 72 * 60 * 60 * 1000; // recruiter shared-data cleanup
const MAX_CLEANUP_ATTEMPTS = 5;

const R2_CACHE_KINDS = ['VC_CACHE', 'VP_CACHE', 'ZKP_CACHE'];

// Called immediately on revocation (RevocationService.revokeCertificate). Schedules
// cleanup_jobs for IPFS_ARTIFACT, R2_WEBP, VC_CACHE, VP_CACHE, ZKP_CACHE, all at
// gc_after = revoked_at + 48h. VC/VP/ZKP cache storage_objects rows have no direct
// certificate_version_id column (not part of the locked schema); they're correlated by
// the certificate_version_id embedded in the object_key path segment this codebase's own
// VCService/VPService/ZKPService already use when writing those keys.
async function scheduleRevocationCleanup(certificateVersionId, revokedAt) {
  const scheduledFor = new Date(revokedAt.getTime() + GC_WINDOW_MS);
  const jobs = [];

  const pdfArtifact = await prisma.certificate_artifacts.findFirst({
    where: { certificate_version_id: certificateVersionId, artifact_type: 'PDF' },
  });
  if (pdfArtifact) {
    jobs.push({ target_type: 'IPFS_ARTIFACT', target_id: pdfArtifact.storage_object_id, provider: 'FILEBASE_IPFS', scheduled_for: scheduledFor });
  }

  const webpArtifact = await prisma.certificate_artifacts.findFirst({
    where: { certificate_version_id: certificateVersionId, artifact_type: 'WEBP' },
  });
  if (webpArtifact) {
    jobs.push({ target_type: 'R2_WEBP', target_id: webpArtifact.storage_object_id, provider: 'CLOUDFLARE_R2', scheduled_for: scheduledFor });
  }

  for (const kind of R2_CACHE_KINDS) {
    const caches = await prisma.storage_objects.findMany({
      where: { object_kind: kind, object_key: { contains: certificateVersionId }, status: 'ACTIVE' },
    });
    for (const c of caches) {
      jobs.push({ target_type: kind, target_id: c.id, provider: 'CLOUDFLARE_R2', scheduled_for: scheduledFor });
    }
  }

  if (jobs.length > 0) {
    await prisma.cleanup_jobs.createMany({ data: jobs });
  }
  return jobs.length;
}

// Called when a bulk_issuance_batches row's combined PDF becomes eligible (48h after
// batch completion). The combined PDF itself isn't produced yet, but the scheduling
// function is implemented so it's ready the moment that gap is closed.
async function scheduleBulkPdfCleanup(bulkIssuanceBatchId, completedAt) {
  const batch = await prisma.bulk_issuance_batches.findUnique({ where: { id: bulkIssuanceBatchId } });
  if (!batch?.combined_pdf_storage_object_id) return 0;
  await prisma.cleanup_jobs.create({
    data: {
      target_type: 'R2_BULK_PDF',
      target_id: batch.combined_pdf_storage_object_id,
      provider: 'CLOUDFLARE_R2',
      scheduled_for: new Date(completedAt.getTime() + GC_WINDOW_MS),
    },
  });
  return 1;
}

// Called when a credential_requests row's delivered payload is created (ConsentService.
// approveCredentialRequest): exactly 72h from delivery.
async function scheduleSharedPayloadCleanup(storageObjectId, deliveredAt) {
  await prisma.cleanup_jobs.create({
    data: {
      target_type: 'SHARED_CREDENTIAL_PAYLOAD',
      target_id: storageObjectId,
      provider: 'CLOUDFLARE_R2',
      scheduled_for: new Date(deliveredAt.getTime() + SHARED_PAYLOAD_WINDOW_MS),
    },
  });
}

function isNotFoundError(err) {
  const name = err?.name || err?.Code || '';
  return name.includes('NotFound') || name.includes('NoSuchKey');
}

async function processOneCleanupJob(job) {
  const storageObject = await prisma.storage_objects.findUnique({ where: { id: job.target_id } });
  // Idempotent: already cleaned up, or the row is gone entirely. Either way there is
  // nothing left to delete, and that is success, not failure.
  if (!storageObject || storageObject.status === 'DELETED' || storageObject.status === 'UNPINNED') {
    return;
  }

  if (job.target_type === 'IPFS_ARTIFACT') {
    const artifact = await prisma.certificate_artifacts.findFirst({ where: { storage_object_id: storageObject.id } });
    const version = artifact ? await prisma.certificate_versions.findUnique({ where: { id: artifact.certificate_version_id } }) : null;
    const certificate = version ? await prisma.certificates.findUnique({ where: { id: version.certificate_id } }) : null;
    if (!certificate) {
      // The owning certificate is gone (shouldn't happen, certificates are never
      // deleted, but defensively idempotent rather than crashing on an orphan).
      await prisma.storage_objects.update({ where: { id: storageObject.id }, data: { status: 'UNPINNED' } });
      return;
    }
    try {
      await filebase.unpinCertificatePdf(storageObject.bucket, certificate.certificate_id);
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
    }
    await prisma.storage_objects.update({ where: { id: storageObject.id }, data: { status: 'UNPINNED' } });
    return;
  }

  // R2_WEBP, R2_BULK_PDF, R2_TEMPLATE, VC_CACHE, VP_CACHE, ZKP_CACHE, SHARED_CREDENTIAL_PAYLOAD
  try {
    await r2.deleteObject(storageObject.bucket, storageObject.object_key);
  } catch (err) {
    if (!isNotFoundError(err)) throw err;
  }
  await prisma.storage_objects.update({ where: { id: storageObject.id }, data: { status: 'DELETED', deleted_at: new Date() } });

  if (job.target_type === 'SHARED_CREDENTIAL_PAYLOAD') {
    await prisma.credential_requests.updateMany({
      where: { delivered_payload_storage_object_id: storageObject.id },
      data: { delivered_payload_storage_object_id: null },
    });
  }
}

// Dispatched by GARBAGE_COLLECTION background jobs (lib/jobProcessor.js). Processes
// every due cleanup_jobs row. A failed step increments attempts and records
// error_message, staying QUEUED for retry on the next run, up to MAX_CLEANUP_ATTEMPTS;
// beyond that it's marked FAILED terminally rather than retried forever.
async function runGarbageCollection(limit = 50) {
  const dueJobs = await prisma.cleanup_jobs.findMany({
    where: { status: 'QUEUED', scheduled_for: { lte: new Date() } },
    take: limit,
    orderBy: { scheduled_for: 'asc' },
  });

  let completed = 0;
  let failed = 0;
  for (const job of dueJobs) {
    try {
      await processOneCleanupJob(job);
      await prisma.cleanup_jobs.update({ where: { id: job.id }, data: { status: 'COMPLETED', processed_at: new Date() } });
      completed += 1;
    } catch (err) {
      const attempts = job.attempts + 1;
      await prisma.cleanup_jobs.update({
        where: { id: job.id },
        data: {
          status: attempts >= MAX_CLEANUP_ATTEMPTS ? 'FAILED' : 'QUEUED',
          attempts,
          error_message: String(err.message || err).slice(0, 2000),
        },
      });
      failed += 1;
    }
  }
  return { completed, failed, total: dueJobs.length };
}

module.exports = {
  scheduleRevocationCleanup,
  scheduleBulkPdfCleanup,
  scheduleSharedPayloadCleanup,
  runGarbageCollection,
};
