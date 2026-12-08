/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const express = require('express');

const InstitutionService = require('../services/InstitutionService');
const InstitutionUserService = require('../services/InstitutionUserService');
const RecruiterService = require('../services/RecruiterService');
const BackgroundJobService = require('../services/BackgroundJobService');
const APIClientService = require('../services/APIClientService');
const PlatformAdminService = require('../services/PlatformAdminService');
const authenticate = require('../middleware/authenticate');
const { requireRole } = require('../middleware/rbac');
const { requireOwnInstitution } = require('../middleware/tenantIsolation');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

router.use(authenticate);

// exact path. SUPER_ADMIN only.
router.post('/institutions', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    const { name, adminName, phone } = req.body || {};
    const result = await InstitutionService.createInstitution({ name, adminName, phone }, req.auth.userId, req);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

// exact path. gives this capability to Institution Admin;
// namespace placement gives it to Super Admin platform-wide. Both are allowed, with
// Institution Admin restricted to their own institution.
router.post(
  '/institutions/:id/users',
  requireRole('SUPER_ADMIN', 'INSTITUTION_ADMIN'),
  requireOwnInstitution((req) => req.params.id),
  async (req, res, next) => {
    try {
      const { name, phone, role } = req.body || {};
      const result = await InstitutionUserService.createInstitutionUser(
        { institutionId: req.params.id, name, phone, role },
        req.auth.userId,
        req,
      );
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  },
);

// Additive: createInstitutionUser above existed with no way to see what had
// already been created. Same role/tenant rules as creation.
router.get(
  '/institutions/:id/users',
  requireRole('SUPER_ADMIN', 'INSTITUTION_ADMIN'),
  requireOwnInstitution((req) => req.params.id),
  async (req, res, next) => {
    try {
      sendSuccess(res, { items: await InstitutionUserService.listInstitutionUsers(req.params.id) });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/institutions/:id/users/:userId/status',
  requireRole('SUPER_ADMIN', 'INSTITUTION_ADMIN'),
  requireOwnInstitution((req) => req.params.id),
  async (req, res, next) => {
    try {
      const result = await InstitutionUserService.setInstitutionUserStatus(
        req.params.id,
        req.params.userId,
        req.body?.status,
        req.auth.userId,
        req,
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

// exact path. SUPER_ADMIN only.
router.post('/recruiters', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    const { organizationName, hrName, hrPhone, officialWebsite } = req.body || {};
    const result = await RecruiterService.createRecruiter(
      { organizationName, hrName, hrPhone, officialWebsite },
      req.auth.userId,
      req,
    );
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

// exact paths. SUPER_ADMIN only, platform-wide job visibility/control.
router.get('/jobs', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    const { status, jobType, limit } = req.query || {};
    sendSuccess(res, { items: await BackgroundJobService.listJobsAdmin({ status, jobType, limit }) });
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:id/retry', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await BackgroundJobService.retryJobAdmin(req.params.id));
  } catch (err) {
    next(err);
  }
});

// exact paths. SUPER_ADMIN only, platform-wide API-client management (M8).
router.post('/api-clients', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    const result = await APIClientService.createApiClient(req.body || {}, req.auth.userId, req);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.post('/api-clients/:id/rotate-secret', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await APIClientService.rotateSecret(req.params.id, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

// Additive: see APIClientService.listApiClients / updateApiClient / deleteApiClient.
router.get('/api-clients', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await APIClientService.listApiClients() });
  } catch (err) {
    next(err);
  }
});

router.patch('/api-clients/:id', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await APIClientService.updateApiClient(req.params.id, req.body || {}, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

router.delete('/api-clients/:id', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await APIClientService.deleteApiClient(req.params.id, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

// Additive dashboard endpoints: browsing/managing what already exists, and
// read-only platform health signals. SUPER_ADMIN only throughout.

router.get('/institutions', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await PlatformAdminService.listInstitutions() });
  } catch (err) {
    next(err);
  }
});

router.patch('/institutions/:id/status', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await PlatformAdminService.setInstitutionStatus(req.params.id, req.body?.status, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

router.get('/recruiters', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await PlatformAdminService.listRecruiters() });
  } catch (err) {
    next(err);
  }
});

router.patch('/recruiters/:id/status', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await PlatformAdminService.setRecruiterStatus(req.params.id, req.body?.status, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/reset-password', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await PlatformAdminService.resetUserPassword(req.params.id, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

router.get('/metrics', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await PlatformAdminService.getPlatformMetrics());
  } catch (err) {
    next(err);
  }
});

router.get('/audit-log', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await PlatformAdminService.getRecentAuditLog(req.query?.limit) });
  } catch (err) {
    next(err);
  }
});

router.get('/system-status', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await PlatformAdminService.getSystemStatus());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
