const crypto = require('crypto');
const prisma = require('./prisma');
const ArtifactService = require('../services/ArtifactService');
const SelfVerificationService = require('../services/SelfVerificationService');
const BulkIssuanceService = require('../services/BulkIssuanceService');
const GCService = require('../services/GCService');

// MASTER_CONTEXT §17 / roadmap M5/M7: PostgreSQL-backed lease-based job processing,
// co-located in the same process as Express (no separate worker container/Redis/queue).
// Transient failures retry up to 3 times; integrity failures (a signature/
// hash/artifact mismatch) are NOT retried and block activation immediately.
//
// CERTIFICATE_ISSUANCE is live-verified end-to-end via a synthetic-but-realistic
// certificate, since a *real* institution issuance is still blocked on catalog data.
// BULK_CERTIFICATE_ISSUANCE reuses the exact same
// per-item pipeline (BulkIssuanceService.processOneItem -> ArtifactService ->
// SelfVerificationService) bounded by WORKER_CONCURRENCY, so it inherits the same
// live-verified crypto/storage/blockchain path; only the batch-orchestration logic itself
// (selection, per-item failure isolation, Merkle batching) is new and not yet
// live-tested against real chain/storage credentials.

const WORKER_ID = `${process.pid}-${crypto.randomUUID()}`;
const POLL_INTERVAL_MS = 5000;
const MAX_RETRY_ATTEMPTS = 3;
// SRS §90 / roadmap M10: GARBAGE_COLLECTION has no natural per-event trigger the way
// CERTIFICATE_ISSUANCE does (a user action) — it must run periodically. Rather than
// adding an external scheduler (forbidden — single container only), the
// processor's own poll loop self-schedules a new GARBAGE_COLLECTION background_jobs row
// once the previous one is no longer QUEUED/RUNNING and this interval has elapsed.
const GC_INTERVAL_MS = 5 * 60 * 1000;

function leaseSeconds() {
  return Number(process.env.JOB_LEASE_SECONDS) || 60;
}

function workerConcurrency() {
  return Number(process.env.WORKER_CONCURRENCY) || 2;
}

// Atomically claims up to `limit` jobs: either QUEUED, or RUNNING with an expired lease
// (a stale job from a container restart — MASTER_CONTEXT §17). FOR UPDATE SKIP LOCKED
// keeps this safe even if WORKER_CONCURRENCY runs multiple claims concurrently in-process.
async function claimJobs(limit) {
  return prisma.$queryRaw`
    UPDATE background_jobs
    SET status = 'RUNNING',
        lease_owner = ${WORKER_ID},
        lease_expires_at = NOW() + (${leaseSeconds()} || ' seconds')::interval,
        started_at = COALESCE(started_at, NOW()),
        heartbeat_at = NOW(),
        attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM background_jobs
      WHERE job_type IN ('CERTIFICATE_ISSUANCE', 'BULK_CERTIFICATE_ISSUANCE', 'GARBAGE_COLLECTION')
        AND (
          status = 'QUEUED'
          OR (status = 'RUNNING' AND lease_expires_at < NOW())
        )
      ORDER BY created_at ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
  `;
}

// Distinguishes retryable transient failures from integrity failures that must block
// immediately without retry (MASTER_CONTEXT §17, SRS §72.6/§89.4). Errors thrown with
// `err.integrityFailure = true` (e.g. artifact-too-large, signature mismatch) are
// treated as non-retryable; everything else (network/storage errors) is transient.
// Deterministic failures (re-running the exact same inputs would fail identically) must
// never be retried, per SRS §72.6/§89.4 and TEST_MATRIX §ISSUANCE-2/§ISSUANCE-3.
const NON_RETRYABLE_CODES = new Set(['CERTIFICATE_ARTIFACT_TOO_LARGE']);

async function completeJobFailure(job, err) {
  const isIntegrityFailure = err.integrityFailure === true || NON_RETRYABLE_CODES.has(err.code);
  const attemptsExhausted = job.attempts >= MAX_RETRY_ATTEMPTS;
  const willRetry = !isIntegrityFailure && !attemptsExhausted;

  await prisma.background_jobs.update({
    where: { id: job.id },
    data: {
      status: willRetry ? 'QUEUED' : 'FAILED',
      lease_owner: null,
      lease_expires_at: null,
      error_code: isIntegrityFailure ? 'ISSUANCE_FAILED' : 'INTERNAL_ERROR',
      error_message: String(err.message || err).slice(0, 2000),
      last_error_retryable: willRetry,
      retry_at: willRetry ? new Date(Date.now() + 2 ** job.attempts * 1000) : null,
    },
  });

  // BULK_CERTIFICATE_ISSUANCE has no single certificateVersionId of its own — per-item
  // failures are handled entirely inside BulkIssuanceService.processBulkIssuance, which
  // never rethrows for an individual student's failure (SRS §72.7). Reaching this catch
  // for a bulk job means processBulkIssuance itself threw, i.e. something outside the
  // per-item pipeline broke (e.g. the batch row was missing) — there is no single
  // certificate to mark FAILED.
  if (isIntegrityFailure && job.job_type === 'CERTIFICATE_ISSUANCE') {
    await prisma.certificate_versions.update({
      where: { id: job.payload.certificateVersionId },
      data: { status: 'FAILED' },
    });
  }
}

async function processCertificateIssuanceJob(job) {
  await ArtifactService.processCertificateArtifacts(job.payload.certificateVersionId);
  await prisma.certificate_versions.update({
    where: { id: job.payload.certificateVersionId },
    data: { status: 'ISSUED' },
  });

  // SRS §89.4/§72.5: certificate is never shown as VALID until self-verification
  // passes. Runs in the same job/attempt — a transient self-verification failure here
  // throws un-flagged (retryable), an integrity failure throws with
  // err.integrityFailure = true (non-retryable, already sets certificate_versions to
  // FAILED internally).
  await SelfVerificationService.selfVerify(job.payload.certificateVersionId);
}

async function processGarbageCollectionJob() {
  const { completed, failed, total } = await GCService.runGarbageCollection();
  console.log(`GARBAGE_COLLECTION: processed ${completed}/${total} cleanup_jobs (${failed} failed).`);
}

async function processJob(job) {
  try {
    if (job.job_type === 'BULK_CERTIFICATE_ISSUANCE') {
      await BulkIssuanceService.processBulkIssuance(job.payload.bulkIssuanceBatchId);
    } else if (job.job_type === 'GARBAGE_COLLECTION') {
      await processGarbageCollectionJob();
    } else {
      await processCertificateIssuanceJob(job);
    }

    await prisma.background_jobs.update({
      where: { id: job.id },
      data: {
        status: 'COMPLETED',
        lease_owner: null,
        lease_expires_at: null,
        completed_at: new Date(),
        progress_percent: 100,
      },
    });
  } catch (err) {
    console.error(`${job.job_type} job ${job.id} failed (attempt ${job.attempts}):`, err.message);
    await completeJobFailure(job, err);
  }
}

async function maybeScheduleGarbageCollection() {
  const pending = await prisma.background_jobs.findFirst({
    where: { job_type: 'GARBAGE_COLLECTION', status: { in: ['QUEUED', 'RUNNING'] } },
  });
  if (pending) return;

  const lastCompleted = await prisma.background_jobs.findFirst({
    where: { job_type: 'GARBAGE_COLLECTION', status: 'COMPLETED' },
    orderBy: { completed_at: 'desc' },
  });
  if (lastCompleted && Date.now() - lastCompleted.completed_at.getTime() < GC_INTERVAL_MS) return;

  await prisma.background_jobs.create({ data: { job_type: 'GARBAGE_COLLECTION', status: 'QUEUED', payload: {} } });
}

async function pollOnce() {
  await maybeScheduleGarbageCollection().catch((err) => console.error('GC self-scheduling error:', err));
  const jobs = await claimJobs(workerConcurrency());
  await Promise.all(jobs.map(processJob));
}

let pollIntervalHandle = null;
let inFlightPoll = null;

function startProcessorLoop() {
  pollIntervalHandle = setInterval(() => {
    inFlightPoll = pollOnce()
      .catch((err) => console.error('Job processor poll error:', err))
      .finally(() => {
        inFlightPoll = null;
      });
  }, POLL_INTERVAL_MS);
}

// Graceful-shutdown hook (SIGTERM/SIGINT, see src/index.js): stops scheduling new poll
// cycles and waits for whichever pollOnce() call is currently in flight — each already-
// claimed job's own DB transaction/lease still governs its own atomicity, but letting an
// in-flight cycle finish avoids leaving a job's lease held right up to its expiry for no
// reason on an ordinary container restart.
async function stopProcessorLoop() {
  if (pollIntervalHandle) {
    clearInterval(pollIntervalHandle);
    pollIntervalHandle = null;
  }
  if (inFlightPoll) {
    await inFlightPoll;
  }
}

module.exports = { startProcessorLoop, stopProcessorLoop, pollOnce, claimJobs };
