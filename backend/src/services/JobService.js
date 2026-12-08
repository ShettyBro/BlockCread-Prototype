/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const { mapDbConstraintError } = require('../utils/dbError');
const AppError = require('../utils/AppError');

// SKILL and CERTIFICATION exist in the requirement_type enum but are not an
// authoritative eligibility input in the prototype: rejected at the service layer.
const SUPPORTED_REQUIREMENT_TYPES = [
  'QUALIFICATION',
  'COURSE',
  'SPECIALIZATION',
  'MIN_CGPA',
  'MAX_BACKLOGS',
  'GRADUATION_YEAR',
  'SEMESTER',
];
const CATALOG_REQUIREMENT_TYPES = ['QUALIFICATION', 'COURSE', 'SPECIALIZATION'];

function validateRequirementGroups(groups) {
  if (!Array.isArray(groups) || groups.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'At least one requirement group is required.', 400);
  }
  for (const group of groups) {
    if (!group.name || !['ALL', 'ANY'].includes(group.logic)) {
      throw new AppError('VALIDATION_ERROR', 'Each requirement group needs a name and logic of ALL or ANY.', 400);
    }
    if (!Array.isArray(group.requirements) || group.requirements.length === 0) {
      throw new AppError('VALIDATION_ERROR', `Group "${group.name}" must have at least one requirement.`, 400);
    }
    for (const req of group.requirements) {
      if (!SUPPORTED_REQUIREMENT_TYPES.includes(req.type)) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Requirement type "${req.type}" is not supported. SKILL and CERTIFICATION are not authoritative eligibility inputs.`,
          400,
        );
      }
      if (!req.operator) {
        throw new AppError('VALIDATION_ERROR', 'Each requirement needs an operator.', 400);
      }
      if (CATALOG_REQUIREMENT_TYPES.includes(req.type) && (!Array.isArray(req.catalogIds) || req.catalogIds.length === 0)) {
        throw new AppError('VALIDATION_ERROR', `Requirement type "${req.type}" needs at least one catalogIds entry.`, 400);
      }
    }
  }
}

async function createJob(recruiterId, payload, actorUserId, req) {
  const { title, description, applicationUrl, requirementGroups } = payload || {};
  if (!title) {
    throw new AppError('VALIDATION_ERROR', 'title is required.', 400);
  }
  validateRequirementGroups(requirementGroups);

  const job = await prisma.$transaction(async (tx) => {
    const createdJob = await tx.jobs.create({
      data: {
        recruiter_id: recruiterId,
        title,
        description: description || null,
        application_url: applicationUrl || null,
        status: 'DRAFT',
      },
    });

    for (let i = 0; i < requirementGroups.length; i += 1) {
      const group = requirementGroups[i];
      const createdGroup = await tx.job_requirement_groups.create({
        data: { job_id: createdJob.id, name: group.name, logic: group.logic, display_order: i },
      });

      for (let j = 0; j < group.requirements.length; j += 1) {
        const req_ = group.requirements[j];
        const createdRequirement = await tx.job_requirements.create({
          data: {
            job_id: createdJob.id,
            group_id: createdGroup.id,
            requirement_type: req_.type,
            operator: req_.operator,
            value: req_.value !== undefined ? req_.value : {},
            required: req_.required !== false,
            display_order: j,
          },
        });

        if (CATALOG_REQUIREMENT_TYPES.includes(req_.type)) {
          const catalogColumn = { QUALIFICATION: 'qualification_id', COURSE: 'course_id', SPECIALIZATION: 'specialization_id' }[req_.type];
          for (const catalogId of req_.catalogIds) {
            await tx.job_requirement_catalog_options.create({
              data: { job_requirement_id: createdRequirement.id, [catalogColumn]: catalogId },
            });
          }
        }
      }
    }

    await recordAudit(
      {
        actorType: 'RECRUITER_USER',
        actorId: actorUserId,
        action: 'JOB_CREATED',
        entityType: 'jobs',
        entityId: createdJob.id,
        newValue: { title },
        req,
      },
      tx,
    );

    return createdJob;
  }).catch((err) => {
    const mapped = mapDbConstraintError(err, 'Invalid requirement definition.');
    if (mapped) throw mapped;
    throw err;
  });

  return job;
}

async function getOwnedJob(recruiterId, jobId) {
  const job = await prisma.jobs.findFirst({ where: { id: jobId, recruiter_id: recruiterId } });
  if (!job) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Job not found.', 404);
  }
  return job;
}

async function listJobs(recruiterId) {
  return prisma.jobs.findMany({ where: { recruiter_id: recruiterId }, orderBy: { created_at: 'desc' } });
}

// Placement Officers can see recruiter jobs and the eligible candidates belonging to
// their own institution only. There's one GET /recruiter/jobs path shared by both
// roles (no separate placement-officer path), so this reuses it. A Placement Officer
// isn't scoped to one recruiter the way listJobs(recruiterId) is, so they instead see
// every job currently open for eligibility, matching the same PUBLISHED-and-unexpired
// gate EligibilityService already enforces before it will reveal any candidate for a
// job.
async function listPublishedJobs() {
  return prisma.jobs.findMany({
    where: { status: 'PUBLISHED', expires_at: { gt: new Date() } },
    orderBy: { published_at: 'desc' },
  });
}

// Additive: students had no way to browse jobs at all.
// Every published, unexpired job from every recruiter is shown regardless of domain
// (students aren't scoped to "their" jobs the way institution roles are scoped to their
// own institution: there's no such boundary between a student and a job posting), each
// annotated with this student's own eligibility. Eligibility is read-only here (whatever
// EligibilityService.refreshEligibilityForJob last computed) rather than triggering a
// fresh evaluation per job per page load: a student who hasn't been evaluated yet for a
// given job correctly reads UNKNOWN, which is one of the three real eligibility states,
// not a bug to route around.
async function listPublishedJobsForStudent(studentId) {
  const jobs = await prisma.jobs.findMany({
    where: { status: 'PUBLISHED', expires_at: { gt: new Date() } },
    orderBy: { published_at: 'desc' },
  });
  if (jobs.length === 0) return [];

  const recruiterIds = [...new Set(jobs.map((j) => j.recruiter_id))];
  const recruiters = await prisma.recruiters.findMany({ where: { id: { in: recruiterIds } } });
  const recruiterById = new Map(recruiters.map((r) => [r.id, r]));

  const results = await prisma.eligibility_results.findMany({
    where: { job_id: { in: jobs.map((j) => j.id) }, student_id: studentId },
  });
  const resultByJobId = new Map(results.map((r) => [r.job_id, r.result]));

  return jobs.map((job) => ({
    id: job.id,
    title: job.title,
    description: job.description,
    applicationUrl: job.application_url,
    organizationName: recruiterById.get(job.recruiter_id)?.organization_name ?? 'Unknown organization',
    publishedAt: job.published_at,
    expiresAt: job.expires_at,
    eligibility: resultByJobId.get(job.id) ?? 'UNKNOWN',
  }));
}

// Same PUBLISHED-and-unexpired gate as EligibilityService.listEligibleCandidates: a
// Placement Officer must never be able to look up a DRAFT/expired job's detail just by
// guessing its id, matching what they're already allowed to see via /eligibility.
async function getPublishedJob(jobId) {
  const job = await prisma.jobs.findFirst({
    where: { id: jobId, status: 'PUBLISHED', expires_at: { gt: new Date() } },
  });
  if (!job) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Job not found.', 404);
  }
  return job;
}

async function patchJob(recruiterId, jobId, { title, description, applicationUrl }, actorUserId, req) {
  await getOwnedJob(recruiterId, jobId);
  const updated = await prisma.jobs.update({
    where: { id: jobId },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(applicationUrl !== undefined ? { application_url: applicationUrl } : {}),
    },
  });
  await recordAudit({
    actorType: 'RECRUITER_USER',
    actorId: actorUserId,
    action: 'JOB_UPDATED',
    entityType: 'jobs',
    entityId: jobId,
    req,
  });
  return updated;
}

// + trg_validate_job_publication_state: PUBLISHED requires a future expires_at.
async function publishJob(recruiterId, jobId, { expiresAt }, actorUserId, req) {
  await getOwnedJob(recruiterId, jobId);
  if (!expiresAt) {
    throw new AppError('VALIDATION_ERROR', 'expiresAt is required to publish a job.', 400);
  }

  let updated;
  try {
    updated = await prisma.jobs.update({
      where: { id: jobId },
      data: { status: 'PUBLISHED', published_at: new Date(), expires_at: new Date(expiresAt) },
    });
  } catch (err) {
    const mapped = mapDbConstraintError(err, 'expiresAt must be a future date after publication.');
    if (mapped) throw mapped;
    throw err;
  }

  await recordAudit({
    actorType: 'RECRUITER_USER',
    actorId: actorUserId,
    action: 'JOB_PUBLISHED',
    entityType: 'jobs',
    entityId: jobId,
    newValue: { expiresAt },
    req,
  });
  return updated;
}

async function extendJob(recruiterId, jobId, { expiresAt }, actorUserId, req) {
  const job = await getOwnedJob(recruiterId, jobId);
  if (job.status !== 'PUBLISHED') {
    throw new AppError('VALIDATION_ERROR', 'Only a PUBLISHED job can be extended.', 400);
  }
  if (!expiresAt) {
    throw new AppError('VALIDATION_ERROR', 'expiresAt is required.', 400);
  }

  let updated;
  try {
    updated = await prisma.jobs.update({ where: { id: jobId }, data: { expires_at: new Date(expiresAt) } });
  } catch (err) {
    const mapped = mapDbConstraintError(err, 'expiresAt must be a future date after publication.');
    if (mapped) throw mapped;
    throw err;
  }

  await recordAudit({
    actorType: 'RECRUITER_USER',
    actorId: actorUserId,
    action: 'JOB_EXTENDED',
    entityType: 'jobs',
    entityId: jobId,
    newValue: { expiresAt },
    req,
  });
  return updated;
}

async function archiveJob(recruiterId, jobId, actorUserId, req) {
  await getOwnedJob(recruiterId, jobId);
  const updated = await prisma.jobs.update({ where: { id: jobId }, data: { status: 'CLOSED' } });
  await recordAudit({
    actorType: 'RECRUITER_USER',
    actorId: actorUserId,
    action: 'JOB_ARCHIVED',
    entityType: 'jobs',
    entityId: jobId,
    req,
  });
  return updated;
}

module.exports = {
  createJob,
  listJobs,
  listPublishedJobs,
  getOwnedJob,
  getPublishedJob,
  patchJob,
  publishJob,
  extendJob,
  archiveJob,
  listPublishedJobsForStudent,
};
