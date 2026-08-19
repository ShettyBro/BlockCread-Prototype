const { Prisma } = require('@prisma/client');
const AppError = require('./AppError');

// Maps three classes of database/ORM rejection into a safe, user-facing VALIDATION_ERROR:
//  1. Prisma-recognized FK/not-found violations (P2003, P2025).
//  2. Custom business-rule RAISE EXCEPTION triggers authored directly in the SQL schema
//     (e.g. trg_validate_academic_catalog_consistency) — these surface through Prisma as
//     PrismaClientUnknownRequestError with the Postgres error text embedded in .message.
//     The RAISE EXCEPTION text is schema-authored and safe to show to the caller (it
//     never contains secrets); anything else is rethrown and becomes a 500.
//  3. Prisma-side input validation (PrismaClientValidationError — e.g. a string that
//     doesn't match a Postgres enum type, wrong argument type/shape). Found via live
//     testing: passing an invalid revocation_reason_code enum value produced an opaque
//     500 instead of a clean 400, since this error class was never handled here. Prisma's
//     own message for this class includes the entire formatted call arguments (not just
//     the specific problem), which is too verbose/structurally revealing to return
//     verbatim — the caller-supplied fallbackMessage is used instead, matching case 1.
function mapDbConstraintError(err, fallbackMessage) {
  if (err.code === 'P2003' || err.code === 'P2025') {
    return new AppError('VALIDATION_ERROR', fallbackMessage, 400);
  }
  if (err instanceof Prisma.PrismaClientValidationError) {
    return new AppError('VALIDATION_ERROR', fallbackMessage, 400);
  }
  // Captures the full message content even when it contains escaped quotes (Postgres's
  // own messages routinely quote identifiers, e.g. `relation "template_fields"`, which a
  // naive `[^"]+` capture truncates at the first escaped quote — found via live testing,
  // where a real CHECK-constraint violation message came back as the truncated fragment
  // "new row for relation \" instead of failing safely). `(?:[^"\\]|\\.)*` consumes any
  // non-quote/non-backslash character, or a backslash followed by anything (an escape
  // sequence), so an escaped `\"` is treated as content rather than a terminator.
  const match = /PostgresError \{[^}]*message: "((?:[^"\\]|\\.)*)"/.exec(err.message || '');
  // Every RAISE EXCEPTION in the SQL schema is hand-authored, static business-rule text
  // (e.g. "Active template % is immutable..."); none of them read like Postgres's own
  // auto-generated constraint-violation wording ("duplicate key value violates unique
  // constraint ..."). Excluding that shape is a defense-in-depth guard against ever
  // surfacing a generic Postgres constraint message here in the future (e.g. if a new
  // constraint type isn't yet mapped to P2002/P2003 by Prisma) — every message this
  // codebase's own triggers actually raise today still matches and is returned unchanged.
  if (match && !/violates?\s.*\sconstraint/i.test(match[1])) {
    return new AppError('VALIDATION_ERROR', match[1], 400);
  }
  if (match) {
    // A real Postgres-native constraint violation (not one of our own trigger messages) —
    // still a client input problem, so still a clean 400, just with the safe fallback text
    // instead of Postgres's internal wording (which could name real table/constraint
    // internals). Previously this fell through to `return null`, which meant the caller's
    // `catch` block re-threw the raw, unhandled Prisma error and produced an opaque 500 —
    // a real regression introduced alongside the exclusion check above, only now visible
    // because the truncation bug this same fix addresses had been hiding the "violates ...
    // constraint" text from ever matching it.
    return new AppError('VALIDATION_ERROR', fallbackMessage, 400);
  }
  return null;
}

module.exports = { mapDbConstraintError };
