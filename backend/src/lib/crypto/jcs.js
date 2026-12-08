/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const canonicalize = require('canonicalize');

// Builds canonical_credential_v1 from already-materialized snapshot/version/
// institution/student data (never raw PostgreSQL rows). Only credential claims and
// stable credential context are included; operational UUIDs, job IDs, storage URLs,
// cache/GC/workflow state, blockchain tx hash, Merkle proof, and current revocation
// status are excluded: never pass those fields into this function.
//
// decimalToNumber converts Prisma Decimal (NUMERIC columns) to a plain JS number.
// CGPA is NUMERIC(3,1): values in the 1.0-10.0 range at one decimal place round-trip
// exactly through standard IEEE-754 double formatting, so this stays deterministic.
function decimalToNumber(value) {
  if (value === null || value === undefined) return undefined;
  return Number(value);
}

function omitUndefined(obj) {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && value !== null) result[key] = value;
  }
  return result;
}

function buildCanonicalCredential({
  certificateId,
  versionNumber,
  credentialType,
  issuerIdentifier,
  issuerName,
  subjectIdentifier,
  subjectName,
  qualification,
  course,
  specialization,
  semester,
  cgpa,
  backlogs,
  graduationYear,
  issuedAt,
}) {
  const doc = {
    canonicalization_version: 'v1',
    credential_id: certificateId,
    credential_version: versionNumber,
    credential_type: credentialType,
    issuer: omitUndefined({ identifier: issuerIdentifier, name: issuerName }),
    subject: omitUndefined({ identifier: subjectIdentifier, name: subjectName }),
    academic: omitUndefined({
      qualification,
      course,
      specialization,
      semester,
      cgpa: decimalToNumber(cgpa),
      backlogs,
      graduation_year: graduationYear,
    }),
    issued_at: issuedAt,
  };
  return omitUndefined(doc);
}

// Returns the exact UTF-8 byte sequence that gets SHA-256 hashed.
function canonicalBytes(canonicalCredential) {
  const json = canonicalize(canonicalCredential);
  return Buffer.from(json, 'utf8');
}

module.exports = { buildCanonicalCredential, canonicalBytes };
