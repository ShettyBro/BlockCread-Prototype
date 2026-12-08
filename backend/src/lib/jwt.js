/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // access JWT lifetime 15 minutes
const ALGORITHM = 'HS256';

function signAccessToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

// Pinning algorithms prevents a token whose header claims a different algorithm
// (e.g. alg: none, or an asymmetric algorithm misused against this symmetric secret)
// from ever being accepted, regardless of what the token itself claims.
function verifyAccessToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITHM] });
}

module.exports = { signAccessToken, verifyAccessToken, ACCESS_TOKEN_TTL_SECONDS };
