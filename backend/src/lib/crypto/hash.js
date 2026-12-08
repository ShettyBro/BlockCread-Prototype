/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const { canonicalBytes } = require('./jcs');

// credential_hash = SHA-256(JCS(canonical_credential_v1)), stored as
// 64 lowercase hex characters.
function credentialHash(canonicalCredential) {
  return crypto.createHash('sha256').update(canonicalBytes(canonicalCredential)).digest('hex');
}

// artifact_hash = SHA-256(raw bytes) for PDF or WebP: a distinct concept from
// credential_hash (bytes vs. logical claims), never confused.
function artifactHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// certificate_id_hash = SHA-256(UTF-8(certificate_id)) as a raw 32-byte Buffer (NOT
// hex text): feeds directly into the Merkle leaf construction.
function certIdHashBytes(certificateId) {
  return crypto.createHash('sha256').update(Buffer.from(certificateId, 'utf8')).digest();
}

module.exports = { credentialHash, artifactHash, certIdHashBytes };
