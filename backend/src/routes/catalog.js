/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const express = require('express');

const CatalogService = require('../services/CatalogService');
const authenticate = require('../middleware/authenticate');
const { requireRole } = require('../middleware/rbac');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

router.use(authenticate);

router.get('/qualifications', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await CatalogService.listQualifications() });
  } catch (err) {
    next(err);
  }
});

router.get('/courses', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await CatalogService.listCourses(req.query.qualificationId) });
  } catch (err) {
    next(err);
  }
});

router.get('/specializations', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await CatalogService.listSpecializations(req.query.courseId) });
  } catch (err) {
    next(err);
  }
});

router.get('/credential-fields', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await CatalogService.listCredentialFields() });
  } catch (err) {
    next(err);
  }
});

// Additive: see CatalogService.findOrCreateQualification.
// ACADEMIC_MANAGER only, matching who manages academic records elsewhere.
router.post('/qualifications', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    sendSuccess(res, await CatalogService.findOrCreateQualification(req.body?.name), 201);
  } catch (err) {
    next(err);
  }
});

router.post('/courses', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    sendSuccess(
      res,
      await CatalogService.findOrCreateCourse(req.body?.qualificationId, req.body?.name, req.body?.durationYears),
      201,
    );
  } catch (err) {
    next(err);
  }
});

router.post('/specializations', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    sendSuccess(res, await CatalogService.findOrCreateSpecialization(req.body?.courseId, req.body?.name), 201);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
