/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const AppError = require('../utils/AppError');

// Login failures: 10 per 15 minutes per (IP, login identifier). login_logs has no
// column for the raw attempted identifier on failed/unknown accounts, so this tracks
// it in-memory instead (single-container, no Redis).
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

const failuresByKey = new Map();

function key(ip, loginId) {
  return `${ip}::${String(loginId || '').toLowerCase()}`;
}

function pruneOld(timestamps, now) {
  return timestamps.filter((t) => now - t < WINDOW_MS);
}

function checkLoginRateLimit(req, res, next) {
  const ip = req.ip;
  const loginId = req.body?.loginId;
  const k = key(ip, loginId);
  const now = Date.now();
  const timestamps = pruneOld(failuresByKey.get(k) || [], now);
  failuresByKey.set(k, timestamps);

  if (timestamps.length >= MAX_FAILURES) {
    res.setHeader('Retry-After', Math.ceil(WINDOW_MS / 1000));
    next(new AppError('AUTH_TOO_MANY_ATTEMPTS', 'Too many failed login attempts. Try again later.', 429));
    return;
  }

  next();
}

function recordLoginFailure(req) {
  const k = key(req.ip, req.body?.loginId);
  const now = Date.now();
  const timestamps = pruneOld(failuresByKey.get(k) || [], now);
  timestamps.push(now);
  failuresByKey.set(k, timestamps);
}

function clearLoginFailures(req) {
  failuresByKey.delete(key(req.ip, req.body?.loginId));
}

module.exports = { checkLoginRateLimit, recordLoginFailure, clearLoginFailures };
