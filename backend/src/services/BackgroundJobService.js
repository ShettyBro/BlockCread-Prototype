/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');

// GET /api/v1/institution/jobs/:id: INSTITUTION_ADMIN, ACADEMIC_MANAGER.
// Tenant-scoped: a job belonging to another institution is reported as not found, never
// as a 403.
//
// Named BackgroundJobService (not JobService) to avoid colliding with the pre-existing
// services/JobService.js, which manages recruiter job postings (the jobs table), an
// entirely different domain object that happens to share the word "job".
async function getInstitutionJob(institutionId, jobId) {
  const job = await prisma.background_jobs.findFirst({ where: { id: jobId, institution_id: institutionId } });
  if (!job) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Job not found.', 404);
  }
  return job;
}

// GET /api/v1/admin/jobs: SUPER_ADMIN, platform-wide. Optional status/jobType query
// filters and a bounded limit (default 50, max 200) keep the endpoint usable once job
// volume grows.
async function listJobsAdmin({ status, jobType, limit } = {}) {
  const boundedLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  return prisma.background_jobs.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(jobType ? { job_type: jobType } : {}),
    },
    orderBy: { created_at: 'desc' },
    take: boundedLimit,
  });
}

// POST /api/v1/admin/jobs/:id/retry: SUPER_ADMIN, platform-wide. Only a
// FAILED job can be manually retried (QUEUED/RUNNING/COMPLETED/CANCELLED are all
// operator-error to force-retry). Resets attempts to 0 so a manual operator retry gets
// the full 3-attempt transient-failure budget again, rather than immediately
// re-exhausting whatever attempts remained when it was marked FAILED.
async function retryJobAdmin(jobId) {
  const job = await prisma.background_jobs.findUnique({ where: { id: jobId } });
  if (!job) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Job not found.', 404);
  }
  if (job.status !== 'FAILED') {
    throw new AppError('VALIDATION_ERROR', `Job cannot be retried from its current status (${job.status}).`, 400);
  }

  return prisma.background_jobs.update({
    where: { id: jobId },
    data: {
      status: 'QUEUED',
      attempts: 0,
      error_code: null,
      error_message: null,
      last_error_retryable: true,
      retry_at: null,
      lease_owner: null,
      lease_expires_at: null,
    },
  });
}

module.exports = { getInstitutionJob, listJobsAdmin, retryJobAdmin };
