/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const express = require('express');
const crypto = require('crypto');
const { loadOrCreateVPKey, VP_KEY_ID } = require('../lib/vpKey');
const { sendSuccess } = require('../utils/response');
const AppError = require('../utils/AppError');

const router = express.Router();

// GET /api/v1/presentation-keys/blockcred-vp-v1: public, no auth. Serves the
// platform VP public key as an RFC 7517 JWK so a verifier can validate a VP's
// DataIntegrityProof without a prior out-of-band exchange.
router.get('/:keyId', (req, res, next) => {
  try {
    if (req.params.keyId !== VP_KEY_ID) {
      throw new AppError('RESOURCE_NOT_FOUND', 'Presentation key not found.', 404);
    }
    const { publicKeyPem } = loadOrCreateVPKey();
    const jwk = crypto.createPublicKey(publicKeyPem).export({ format: 'jwk' });
    sendSuccess(res, { ...jwk, kid: VP_KEY_ID, use: 'sig', alg: 'ES256' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
