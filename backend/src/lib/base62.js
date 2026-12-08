/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

// 10-char Base62, case-sensitive, randomly generated: not derived from student data,
// not a cryptographic hash. Uses randomBytes(10), one byte per output character via
// modulo. The small modulo bias (256 % 62 != 0) is acceptable since this is a
// convenience lookup key, not a cryptographic secret.
function generateCertificateId() {
  const bytes = crypto.randomBytes(10);
  let id = '';
  for (let i = 0; i < 10; i += 1) {
    id += ALPHABET[bytes[i] % 62];
  }
  return id;
}

module.exports = { generateCertificateId };
