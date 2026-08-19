const prisma = require('../lib/prisma');

// certificate_snapshots columns that mirror certificate-bound academic/profile data.
// A changed field is "certificate-bound" for a given certificate only if that
// certificate's snapshot actually captured it (non-null) — different certificate types
// display different subsets of fields (SRS §24).
const SNAPSHOT_COLUMN_BY_FIELD = {
  student_name: 'student_name',
  student_identifier: 'student_identifier',
  qualification: 'qualification',
  course: 'course',
  specialization: 'specialization',
  semester: 'semester',
  cgpa: 'cgpa',
  backlogs: 'backlogs',
  graduation_year: 'graduation_year',
};

// student_name/student_identifier are declared NOT NULL on certificate_snapshots (every
// snapshot always captures them) — unlike the schema's other mirrored columns, which are
// nullable because different certificate types show different subsets of fields. Prisma's
// generated filter type for a non-nullable String column has no `not: null` variant at
// all, so building `{ not: null }` for either of these two throws
// PrismaClientValidationError at request time — only ever hit once a caller actually
// passes 'student_name'/'student_identifier' in changedFields, which nothing did until
// updateStudentName got a route wired to it and this was exercised for the first time.
const ALWAYS_PRESENT_COLUMNS = new Set(['student_name', 'student_identifier']);

// Returns the certificate_version_id list for this student's currently-VALID
// certificates whose snapshot depends on any of the given changed fields. Revoke +
// reissue of the returned versions is implemented in a later milestone (M6/M7); M2
// only identifies impact.
async function findAffectedCertificateVersions(studentId, changedFields) {
  const relevantColumns = changedFields
    .map((f) => SNAPSHOT_COLUMN_BY_FIELD[f])
    .filter(Boolean);

  if (relevantColumns.length === 0) {
    return [];
  }

  const certificates = await prisma.certificates.findMany({
    where: { student_id: studentId },
    select: { id: true },
  });
  if (certificates.length === 0) {
    return [];
  }

  const versions = await prisma.certificate_versions.findMany({
    where: {
      certificate_id: { in: certificates.map((c) => c.id) },
      status: 'VALID',
    },
    select: { id: true },
  });
  if (versions.length === 0) {
    return [];
  }

  // A changed always-present column (name/identifier) means every one of this student's
  // currently-VALID certificates is affected — no snapshot filtering needed, since those
  // two columns are never null on any snapshot row.
  if (relevantColumns.some((c) => ALWAYS_PRESENT_COLUMNS.has(c))) {
    return versions.map((v) => v.id);
  }

  const orConditions = relevantColumns.map((column) => ({ [column]: { not: null } }));

  const snapshots = await prisma.certificate_snapshots.findMany({
    where: {
      certificate_version_id: { in: versions.map((v) => v.id) },
      OR: orConditions,
    },
    select: { certificate_version_id: true },
  });

  return snapshots.map((s) => s.certificate_version_id);
}

module.exports = { findAffectedCertificateVersions };
