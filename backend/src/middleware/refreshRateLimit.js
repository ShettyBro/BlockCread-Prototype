/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const AppError = require('../utils/AppError');

// POST /auth/refresh is unauthenticated and hits the database on every call, so it
// gets its own rate limit too (generous, well above any real refresh pattern). Same
// in-memory sliding-window approach as loginRateLimit.js (single-container, no Redis).
const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 30;

const requestsByIp = new Map();

function pruneOld(timestamps, now) {
  return timestamps.filter((t) => now - t < WINDOW_MS);
}

function checkRefreshRateLimit(req, res, next) {
  const ip = req.ip;
  const now = Date.now();
  const timestamps = pruneOld(requestsByIp.get(ip) || [], now);

  if (timestamps.length >= MAX_REQUESTS) {
    res.setHeader('Retry-After', Math.ceil(WINDOW_MS / 1000));
    next(new AppError('AUTH_TOO_MANY_ATTEMPTS', 'Too many refresh attempts. Try again later.', 429));
    return;
  }

  timestamps.push(now);
  requestsByIp.set(ip, timestamps);
  next();
}

module.exports = { checkRefreshRateLimit };
