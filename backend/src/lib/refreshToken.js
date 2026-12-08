/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // refresh-token lifetime 30 days
const MAX_ACTIVE_SESSIONS = 5; // maximum active sessions per user

function generateOpaqueToken() {
  return crypto.randomBytes(48).toString('base64url');
}

// Keyed with JWT_REFRESH_SECRET so the stored hash cannot be recomputed/correlated
// without the server secret, even though the token itself is high-entropy opaque data.
function hashToken(token) {
  return crypto.createHmac('sha256', process.env.JWT_REFRESH_SECRET).update(token).digest('hex');
}

module.exports = {
  generateOpaqueToken,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
  MAX_ACTIVE_SESSIONS,
};
