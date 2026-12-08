/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const express = require('express');

const VerificationService = require('../services/VerificationService');
const StatsService = require('../services/StatsService');
const { checkVerificationRateLimit } = require('../middleware/verificationRateLimit');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

// Additive endpoint backing real, non-fabricated landing-page counts.
// Aggregate-only, no tenant/student/institution identity, so it's safe unauthenticated.
// Placed before the /:certificateId route so the literal path "stats" is never swallowed
// by the certificate-ID param.
router.get('/stats', async (req, res, next) => {
  try {
    sendSuccess(res, await StatsService.getPublicStats());
  } catch (err) {
    next(err);
  }
});

// Public endpoint, no auth. The browser extension uses this same endpoint.
// Response never includes phone/email/student_identifier/raw academic record/VC/VP/ZKP
// witnesses: VerificationService already only returns the safe subset.
router.get('/:certificateId', checkVerificationRateLimit, async (req, res, next) => {
  try {
    const outcome = await VerificationService.verifyCertificate(req.params.certificateId, 'PUBLIC_ID', req);
    sendSuccess(res, outcome);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
