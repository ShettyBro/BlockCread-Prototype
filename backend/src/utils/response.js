/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
function sendSuccess(res, data, status = 200) {
  res.status(status).json({
    success: true,
    data,
    requestId: res.req.requestId,
  });
}

module.exports = { sendSuccess };
