/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const QRCode = require('qrcode');

// QR encodes https://<DOMAIN>/verify/<certificateId>. No env var carries a public app
// domain directly, so CORS_ORIGINS's first entry is used as the verification domain.
function verificationUrl(certificateId) {
  const origins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  const domain = origins[0] || 'http://localhost:5173';
  return `${domain.replace(/\/$/, '')}/verify/${certificateId}`;
}

// Returns a PNG Buffer of the QR code.
async function generateQrPng(certificateId) {
  return QRCode.toBuffer(verificationUrl(certificateId), {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
  });
}

module.exports = { verificationUrl, generateQrPng };
