/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const express = require('express');

const JobService = require('../services/JobService');
const EligibilityService = require('../services/EligibilityService');
const ConsentService = require('../services/ConsentService');
const authenticate = require('../middleware/authenticate');
const { requireRole } = require('../middleware/rbac');
const { createPartnerRateLimit } = require('../middleware/partnerRateLimit');
const AppError = require('../utils/AppError');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

router.use(authenticate);

// Same expensive call (ZKPService.generateAndVerifyProof) and same budget as the
// partner /zkp route (routes/credentials.js), keyed on the recruiter user since this
// route has no req.apiClient.
const recruiterZkpLimit = createPartnerRateLimit('recruiter-zkp', 5 * 60 * 1000, 10, (req) => req.auth?.recruiterUserId);

// A Placement Officer has no recruiterId of their own: they browse every job
// currently open for eligibility rather than one recruiter's postings (see
// JobService.listPublishedJobs for why).
router.get('/jobs', requireRole('RECRUITER', 'PLACEMENT_OFFICER'), async (req, res, next) => {
  try {
    const items =
      req.auth.role === 'RECRUITER'
        ? await JobService.listJobs(req.auth.recruiterId)
        : await JobService.listPublishedJobs();
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

router.post('/jobs', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    const job = await JobService.createJob(req.auth.recruiterId, req.body, req.auth.userId, req);
    sendSuccess(res, job, 201);
  } catch (err) {
    next(err);
  }
});

// Additive: a single-job GET was simply missing, leaving the frontend's Job Detail
// page permanently broken. Also backs the Placement Officer's read-only view of a
// published job (see JobService.getPublishedJob).
router.get('/jobs/:id', requireRole('RECRUITER', 'PLACEMENT_OFFICER'), async (req, res, next) => {
  try {
    const job =
      req.auth.role === 'RECRUITER'
        ? await JobService.getOwnedJob(req.auth.recruiterId, req.params.id)
        : await JobService.getPublishedJob(req.params.id);
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
});

router.patch('/jobs/:id', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    const job = await JobService.patchJob(req.auth.recruiterId, req.params.id, req.body || {}, req.auth.userId, req);
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:id/publish', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    const job = await JobService.publishJob(req.auth.recruiterId, req.params.id, req.body || {}, req.auth.userId, req);
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:id/extend', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    const job = await JobService.extendJob(req.auth.recruiterId, req.params.id, req.body || {}, req.auth.userId, req);
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:id/archive', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    const job = await JobService.archiveJob(req.auth.recruiterId, req.params.id, req.auth.userId, req);
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:id/eligibility/refresh', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    await JobService.getOwnedJob(req.auth.recruiterId, req.params.id); // ownership check, 404 if not owned
    const result = await EligibilityService.refreshEligibilityForJob(req.params.id);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

// A recruiter never receives student details beyond the eligible list (institution
// name + student name only). Placement Officer is always restricted to their own
// institution regardless of which recruiter posted the job.
router.get('/jobs/:id/eligibility', requireRole('RECRUITER', 'PLACEMENT_OFFICER'), async (req, res, next) => {
  try {
    let institutionFilter;
    if (req.auth.role === 'RECRUITER') {
      await JobService.getOwnedJob(req.auth.recruiterId, req.params.id);
      institutionFilter = undefined;
    } else {
      institutionFilter = req.auth.institutionId;
    }
    sendSuccess(res, { items: await EligibilityService.listEligibleCandidates(req.params.id, institutionFilter) });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/jobs/:id/institutions/:institutionId/eligible',
  requireRole('RECRUITER', 'PLACEMENT_OFFICER'),
  async (req, res, next) => {
    try {
      if (req.auth.role === 'RECRUITER') {
        await JobService.getOwnedJob(req.auth.recruiterId, req.params.id);
      } else if (req.auth.institutionId !== req.params.institutionId) {
        throw new AppError('TENANT_ACCESS_DENIED', 'You do not have access to this institution.', 403);
      }
      sendSuccess(res, {
        items: await EligibilityService.listEligibleCandidates(req.params.id, req.params.institutionId),
      });
    } catch (err) {
      next(err);
    }
  },
);

// exact paths recruiter-driven consent workflow.
router.post('/credential-requests', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    const { jobId, studentId, requestedClaims, requestedProofs, purpose } = req.body || {};
    const result = await ConsentService.createCredentialRequest(
      req.auth.recruiterUserId,
      { jobId, studentId, requestedClaims, requestedProofs, purpose },
      req,
    );
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/credential-requests', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await ConsentService.listRecruiterCredentialRequests(req.auth.recruiterUserId) });
  } catch (err) {
    next(err);
  }
});

router.get('/credential-requests/:id/received', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    sendSuccess(res, await ConsentService.getReceivedInformation(req.auth.recruiterUserId, req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post('/credential-requests/:id/verify', requireRole('RECRUITER'), async (req, res, next) => {
  try {
    sendSuccess(res, await ConsentService.verifyCredentialRequestCertificate(req.auth.recruiterUserId, req.params.id, req));
  } catch (err) {
    next(err);
  }
});

router.post('/credential-requests/:id/proof', requireRole('RECRUITER'), recruiterZkpLimit, async (req, res, next) => {
  try {
    const { circuitIdentifier, statement } = req.body || {};
    sendSuccess(res, await ConsentService.requestProof(req.auth.recruiterUserId, req.params.id, { circuitIdentifier, statement }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
