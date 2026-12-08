/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const AppError = require('../utils/AppError');

// Rate-limits partner/recruiter routes that hit the CPU-expensive ZKP proof generation
// (ZKPService.js). Same in-memory sliding-window approach as the other rate limiters
// (single-container, no Redis), keyed on req.apiClient.id rather than IP, since these
// are authenticated, scoped callers, not anonymous browsers.
const windows = new Map(); // label -> Map<apiClientId, timestamps[]>

function prune(timestamps, windowMs, now) {
  return timestamps.filter((t) => now - t < windowMs);
}

// windowMs/max are per (label, key). keyFn defaults to the partner API client id but
// can be overridden (e.g. req.auth.recruiterUserId) for a route reached through a
// different auth middleware that hits the same expensive call.
function createPartnerRateLimit(label, windowMs, max, keyFn = (req) => req.apiClient?.id) {
  if (!windows.has(label)) windows.set(label, new Map());
  const byClient = windows.get(label);

  return function partnerRateLimit(req, res, next) {
    const clientId = keyFn(req);
    if (!clientId) {
      // The auth middleware in front of this route always runs first and would
      // already have rejected a missing identity; this is just defense-in-depth.
      next(new AppError('AUTH_SESSION_EXPIRED', 'Authentication required.', 401));
      return;
    }

    const now = Date.now();
    const timestamps = prune(byClient.get(clientId) || [], windowMs, now);
    if (timestamps.length >= max) {
      res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
      next(new AppError('RATE_LIMITED', 'Too many requests to this endpoint. Try again later.', 429));
      return;
    }

    timestamps.push(now);
    byClient.set(clientId, timestamps);
    next();
  };
}

module.exports = { createPartnerRateLimit };
