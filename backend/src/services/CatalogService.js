const crypto = require('crypto');
const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');

function slugCode(name) {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// Read-only for the prototype (roadmap M2: "write endpoints optional"). Catalog write
// endpoints are intentionally not implemented — qualification_catalog/course_catalog
// remain unseeded pending an approved dataset.
async function listQualifications() {
  return prisma.qualification_catalog.findMany({
    where: { status: 'ACTIVE' },
    orderBy: { name: 'asc' },
  });
}

async function listCourses(qualificationId) {
  return prisma.course_catalog.findMany({
    where: { status: 'ACTIVE', ...(qualificationId ? { qualification_id: qualificationId } : {}) },
    orderBy: { name: 'asc' },
  });
}

async function listSpecializations(courseId) {
  return prisma.specialization_catalog.findMany({
    where: { status: 'ACTIVE', ...(courseId ? { course_id: courseId } : {}) },
    orderBy: { name: 'asc' },
  });
}

// Additive (not in SRS §87's frozen list) — needed so the certificate editor can bind a
// DATA_BOUND field to a real credential_field_definitions row (required by
// trg_validate_template_field_reference) without hardcoding UUIDs in frontend source.
async function listCredentialFields() {
  return prisma.credential_field_definitions.findMany({
    where: { status: 'ACTIVE', allowed_for_template: true },
    orderBy: { field_key: 'asc' },
  });
}

// Additive (not in SRS §87's frozen list; CatalogService.js's own original comment
// documented catalog writes as "intentionally not implemented" for the prototype phase —
// superseded by explicit real-world need: qualification_id/course_id are NOT NULL
// foreign keys, so a genuinely free-text "type your own" qualification/course in the UI
// is only possible if it's first turned into a real catalog row. `name` is UNIQUE, so
// this is a find-or-create (idempotent by name) rather than a plain insert — two
// institutions typing the same qualification name reuse one shared row rather than
// erroring, matching this project's established idempotent-upsert pattern elsewhere.
async function findOrCreateQualification(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new AppError('VALIDATION_ERROR', 'A qualification name is required.', 400);

  const existing = await prisma.qualification_catalog.findUnique({ where: { name: trimmed } });
  if (existing) return existing;

  try {
    return await prisma.qualification_catalog.create({
      data: { code: slugCode(trimmed), name: trimmed, status: 'ACTIVE' },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      const raced = await prisma.qualification_catalog.findUnique({ where: { name: trimmed } });
      if (raced) return raced;
    }
    throw err;
  }
}

async function findOrCreateCourse(qualificationId, name, durationYears) {
  const trimmed = String(name || '').trim();
  const years = Number(durationYears);
  if (!trimmed) throw new AppError('VALIDATION_ERROR', 'A course name is required.', 400);
  if (!Number.isInteger(years) || years < 1 || years > 5) {
    throw new AppError('VALIDATION_ERROR', 'Course duration must be a whole number of years between 1 and 5.', 400);
  }
  const qualification = await prisma.qualification_catalog.findUnique({ where: { id: qualificationId } });
  if (!qualification) throw new AppError('RESOURCE_NOT_FOUND', 'Qualification not found.', 404);

  const existing = await prisma.course_catalog.findFirst({ where: { qualification_id: qualificationId, name: trimmed } });
  if (existing) return existing;

  try {
    return await prisma.course_catalog.create({
      data: {
        qualification_id: qualificationId,
        code: slugCode(trimmed),
        name: trimmed,
        duration_years: years,
        total_semesters: years * 2,
        status: 'ACTIVE',
      },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      const raced = await prisma.course_catalog.findFirst({ where: { qualification_id: qualificationId, name: trimmed } });
      if (raced) return raced;
    }
    throw err;
  }
}

async function findOrCreateSpecialization(courseId, name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new AppError('VALIDATION_ERROR', 'A specialization name is required.', 400);

  const course = await prisma.course_catalog.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('RESOURCE_NOT_FOUND', 'Course not found.', 404);

  const existing = await prisma.specialization_catalog.findFirst({ where: { course_id: courseId, name: trimmed } });
  if (existing) return existing;

  try {
    return await prisma.specialization_catalog.create({
      data: { course_id: courseId, code: slugCode(trimmed), name: trimmed, status: 'ACTIVE' },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      const raced = await prisma.specialization_catalog.findFirst({ where: { course_id: courseId, name: trimmed } });
      if (raced) return raced;
    }
    throw err;
  }
}

module.exports = {
  listQualifications,
  listCourses,
  listSpecializations,
  listCredentialFields,
  findOrCreateQualification,
  findOrCreateCourse,
  findOrCreateSpecialization,
};
