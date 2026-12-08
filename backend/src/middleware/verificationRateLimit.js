/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const AppError = require('../utils/AppError');

// Public verification rate limits:
//   Per IP: 60 requests/minute (burst 20)
//   Per certificate ID + IP: 10 requests/5 minutes
// Same in-memory sliding-window approach as loginRateLimit.js and for the same reason
// (single-container prototype, no Redis).
const IP_WINDOW_MS = 60 * 1000;
const IP_MAX = 60;
const CERT_WINDOW_MS = 5 * 60 * 1000;
const CERT_MAX = 10;

const byIp = new Map();
const byCertAndIp = new Map();

function prune(timestamps, windowMs, now) {
  return timestamps.filter((t) => now - t < windowMs);
}

function checkVerificationRateLimit(req, res, next) {
  const ip = req.ip;
  const certId = req.params.certificateId || '';
  const now = Date.now();

  const ipTimestamps = prune(byIp.get(ip) || [], IP_WINDOW_MS, now);
  if (ipTimestamps.length >= IP_MAX) {
    res.setHeader('Retry-After', Math.ceil(IP_WINDOW_MS / 1000));
    next(new AppError('RATE_LIMITED', 'Too many verification requests. Try again later.', 429));
    return;
  }

  const certKey = `${certId}::${ip}`;
  const certTimestamps = prune(byCertAndIp.get(certKey) || [], CERT_WINDOW_MS, now);
  if (certTimestamps.length >= CERT_MAX) {
    res.setHeader('Retry-After', Math.ceil(CERT_WINDOW_MS / 1000));
    next(new AppError('RATE_LIMITED', 'Too many verification requests for this certificate. Try again later.', 429));
    return;
  }

  ipTimestamps.push(now);
  certTimestamps.push(now);
  byIp.set(ip, ipTimestamps);
  byCertAndIp.set(certKey, certTimestamps);
  next();
}

module.exports = { checkVerificationRateLimit };
