/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const { Prisma } = require('@prisma/client');
const AppError = require('./AppError');

// Maps DB/ORM errors to a safe VALIDATION_ERROR the caller can see:
//  1. Prisma FK/not-found violations (P2003, P2025).
//  2. Custom RAISE EXCEPTION triggers in the SQL schema (schema-authored text, safe to show).
//  3. Prisma input validation errors (e.g. bad enum value): returns fallbackMessage, since
//     Prisma's own message for this case dumps the full call arguments.
function mapDbConstraintError(err, fallbackMessage) {
  if (err.code === 'P2003' || err.code === 'P2025') {
    return new AppError('VALIDATION_ERROR', fallbackMessage, 400);
  }
  if (err instanceof Prisma.PrismaClientValidationError) {
    return new AppError('VALIDATION_ERROR', fallbackMessage, 400);
  }
  // (?:[^"\\]|\\.)* so an escaped quote inside the Postgres message (e.g. relation
  // \"template_fields\") doesn't truncate the match early.
  const match = /PostgresError \{[^}]*message: "((?:[^"\\]|\\.)*)"/.exec(err.message || '');
  // Our own trigger messages never read like Postgres's generic constraint-violation
  // wording, so excluding that shape is enough to tell them apart.
  if (match && !/violates?\s.*\sconstraint/i.test(match[1])) {
    return new AppError('VALIDATION_ERROR', match[1], 400);
  }
  if (match) {
    // Real Postgres constraint violation: still a 400, but use the safe fallback text
    // instead of Postgres's internal wording.
    return new AppError('VALIDATION_ERROR', fallbackMessage, 400);
  }
  return null;
}

module.exports = { mapDbConstraintError };
