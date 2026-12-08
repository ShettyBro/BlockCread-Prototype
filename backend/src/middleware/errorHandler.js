/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const AppError = require('../utils/AppError');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    if (err.status >= 500) {
      console.error(err);
    }
    res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message },
      requestId: req.requestId,
    });
    return;
  }

  // Never leak internal error details (stack traces, DB errors, key material) to clients.
  console.error(err);
  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    requestId: req.requestId,
  });
}

module.exports = errorHandler;
