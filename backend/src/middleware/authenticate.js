/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const { verifyAccessToken } = require('../lib/jwt');
const AppError = require('../utils/AppError');

// Populates req.auth from the access token only. Institution/recruiter/student identity
// comes exclusively from this server-issued, signed context, never from client-supplied
// request body/query/params.
function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError('AUTH_SESSION_EXPIRED', 'Authentication required.', 401));
    return;
  }

  const token = header.slice('Bearer '.length);

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    next(new AppError('AUTH_SESSION_EXPIRED', 'Session expired or invalid. Please log in again.', 401));
    return;
  }

  req.auth = {
    userId: payload.sub,
    role: payload.role,
    institutionId: payload.institutionId ?? null,
    recruiterId: payload.recruiterId ?? null,
    recruiterUserId: payload.recruiterUserId ?? null,
    studentId: payload.studentId ?? null,
    forcePasswordReset: payload.forcePasswordReset ?? false,
  };

  // A user flagged for mandatory password reset can't use the system until they
  // change it: only change-password and who-am-I stay reachable.
  const path = req.originalUrl.split('?')[0];
  const resetExempt = path === '/api/v1/auth/change-password' || path === '/api/v1/auth/me';
  if (req.auth.forcePasswordReset && !resetExempt) {
    next(new AppError('AUTH_PASSWORD_RESET_REQUIRED', 'Password reset required before continuing.', 403));
    return;
  }

  next();
}

module.exports = authenticate;
