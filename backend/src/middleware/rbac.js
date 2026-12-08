/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const AppError = require('../utils/AppError');

// Role list is server-authoritative, resolved at login time only.
function requireRole(...allowedRoles) {
  return function rbacMiddleware(req, res, next) {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      next(new AppError('FORBIDDEN', 'You do not have permission to perform this action.', 403));
      return;
    }
    next();
  };
}

module.exports = { requireRole };
