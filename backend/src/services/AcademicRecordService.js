/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const ImpactAnalysisService = require('./ImpactAnalysisService');
const AppError = require('../utils/AppError');
const { mapDbConstraintError } = require('../utils/dbError');

const CERT_BOUND_RECORD_FIELDS = {
  qualification_id: 'qualification',
  course_id: 'course',
  specialization_id: 'specialization',
  graduation_year: 'graduation_year',
  cgpa: 'cgpa',
  backlogs: 'backlogs',
  current_semester: 'semester',
};

function diffChangedCertBoundFields(existing, next) {
  const changed = [];
  for (const [column, snapshotField] of Object.entries(CERT_BOUND_RECORD_FIELDS)) {
    const oldValue = existing ? String(existing[column] ?? '') : null;
    const newValue = next[column] !== undefined ? String(next[column] ?? '') : oldValue;
    if (next[column] !== undefined && oldValue !== newValue) {
      changed.push(snapshotField);
    }
  }
  return changed;
}

// cert-bound field changes must be run through ImpactAnalysisService
// before the change commits.
async function upsertAcademicRecord(institutionId, studentId, payload, actorUserId, req) {
  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }

  const existing = await prisma.academic_records.findUnique({ where: { student_id: studentId } });

  const nextValues = {
    qualification_id: payload.qualificationId,
    course_id: payload.courseId,
    specialization_id: payload.specializationId ?? existing?.specialization_id ?? null,
    admission_year: payload.admissionYear ?? existing?.admission_year ?? null,
    graduation_year: payload.graduationYear ?? existing?.graduation_year,
    course_duration_years: payload.courseDurationYears ?? existing?.course_duration_years,
    current_semester: payload.currentSemester ?? existing?.current_semester ?? null,
    cgpa: payload.cgpa ?? existing?.cgpa ?? null,
    backlogs: payload.backlogs ?? existing?.backlogs ?? 0,
  };
  // total_semesters = course_duration_years * 2 is a DB CHECK constraint: derive it
  // rather than trust a separately-supplied value that could drift out of sync.
  nextValues.total_semesters = nextValues.course_duration_years
    ? nextValues.course_duration_years * 2
    : existing?.total_semesters;

  if (
    !existing &&
    (!nextValues.qualification_id ||
      !nextValues.course_id ||
      !nextValues.graduation_year ||
      !nextValues.course_duration_years)
  ) {
    throw new AppError(
      'VALIDATION_ERROR',
      'qualificationId, courseId, graduationYear, and courseDurationYears are required to create an academic record.',
      400,
    );
  }

  const changedCertBoundFields = diffChangedCertBoundFields(existing, payload);
  const nextVersionNumber = (existing?.current_version_number || 0) + 1;

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
    let recordId;
    let version;

    if (existing) {
      recordId = existing.id;
      version = await tx.academic_record_versions.create({
        data: {
          academic_record_id: recordId,
          version_number: nextVersionNumber,
          qualification_id: nextValues.qualification_id,
          course_id: nextValues.course_id,
          specialization_id: nextValues.specialization_id,
          admission_year: nextValues.admission_year,
          graduation_year: nextValues.graduation_year,
          course_duration_years: nextValues.course_duration_years,
          total_semesters: nextValues.total_semesters,
          current_semester: nextValues.current_semester,
          cgpa: nextValues.cgpa,
          backlogs: nextValues.backlogs,
          change_reason: payload.changeReason || null,
          changed_by: actorUserId,
        },
      });
    } else {
      // First-ever creation: the deferred CONSTRAINT TRIGGER trg_assert_academic_current_version
      // unconditionally rejects a NULL current_version_id using the row snapshot captured
      // at the statement that fired it. A separate INSERT-then-UPDATE sequence always
      // leaves a doomed NULL snapshot queued from the INSERT, regardless of what a later
      // UPDATE sets. Pre-generating the version's UUID client-side and setting
      // current_version_id in this same INSERT avoids ever creating a
      // NULL-current_version_id snapshot at all, only possible because
      // fk_academic_current_version was made DEFERRABLE INITIALLY DEFERRED.
      const versionId = crypto.randomUUID();
      const record = await tx.academic_records.create({
        data: {
          id: crypto.randomUUID(),
          student_id: studentId,
          qualification_id: nextValues.qualification_id,
          course_id: nextValues.course_id,
          specialization_id: nextValues.specialization_id,
          admission_year: nextValues.admission_year,
          graduation_year: nextValues.graduation_year,
          course_duration_years: nextValues.course_duration_years,
          total_semesters: nextValues.total_semesters,
          current_semester: nextValues.current_semester,
          cgpa: nextValues.cgpa,
          backlogs: nextValues.backlogs,
          current_version_number: 1,
          current_version_id: versionId,
        },
      });
      recordId = record.id;
      version = await tx.academic_record_versions.create({
        data: {
          id: versionId,
          academic_record_id: recordId,
          version_number: nextVersionNumber,
          qualification_id: nextValues.qualification_id,
          course_id: nextValues.course_id,
          specialization_id: nextValues.specialization_id,
          admission_year: nextValues.admission_year,
          graduation_year: nextValues.graduation_year,
          course_duration_years: nextValues.course_duration_years,
          total_semesters: nextValues.total_semesters,
          current_semester: nextValues.current_semester,
          cgpa: nextValues.cgpa,
          backlogs: nextValues.backlogs,
          change_reason: payload.changeReason || null,
          changed_by: actorUserId,
        },
      });
    }

    const record = await tx.academic_records.update({
      where: { student_id: studentId },
      data: {
        qualification_id: nextValues.qualification_id,
        course_id: nextValues.course_id,
        specialization_id: nextValues.specialization_id,
        admission_year: nextValues.admission_year,
        graduation_year: nextValues.graduation_year,
        course_duration_years: nextValues.course_duration_years,
        total_semesters: nextValues.total_semesters,
        current_semester: nextValues.current_semester,
        cgpa: nextValues.cgpa,
        backlogs: nextValues.backlogs,
        current_version_number: version.version_number,
        current_version_id: version.id,
      },
    });

    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'ACADEMIC_RECORD_UPDATED',
        entityType: 'academic_records',
        entityId: record.id,
        newValue: { versionNumber: version.version_number, changedCertBoundFields },
        req,
      },
      tx,
    );

    return record;
    });
  } catch (err) {
    const mapped = mapDbConstraintError(err, 'qualificationId, courseId, or specializationId does not exist.');
    if (mapped) throw mapped;
    throw err;
  }

  const affectedCertificateVersionIds =
    changedCertBoundFields.length > 0
      ? await ImpactAnalysisService.findAffectedCertificateVersions(studentId, changedCertBoundFields)
      : [];

  return { record: result, affectedCertificateVersionIds };
}

async function upsertSemesterRecord(institutionId, studentId, semesterNumber, payload, actorUserId, req) {
  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }
  const academicRecord = await prisma.academic_records.findUnique({ where: { student_id: studentId } });
  if (!academicRecord) {
    throw new AppError('VALIDATION_ERROR', 'Student has no academic record yet.', 400);
  }

  const existing = await prisma.academic_semester_records.findUnique({
    where: { academic_record_id_semester_number: { academic_record_id: academicRecord.id, semester_number: Number(semesterNumber) } },
  });

  const nextCgpa = payload.cgpa ?? existing?.cgpa ?? null;
  const nextBacklogs = payload.backlogs ?? existing?.backlogs ?? 0;
  // academic_record_status (ACTIVE/INACTIVE/COMPLETED) already exists on this table,
  // reused directly rather than adding a new column: ACTIVE = currently in this
  // semester, COMPLETED = passed, INACTIVE = available for a withdrawn/skipped term.
  const nextStatus = payload.status ?? existing?.status ?? 'ACTIVE';
  const changedCertBoundFields = [];
  if (payload.cgpa !== undefined && String(existing?.cgpa ?? '') !== String(nextCgpa ?? '')) changedCertBoundFields.push('cgpa');
  if (payload.backlogs !== undefined && String(existing?.backlogs ?? '') !== String(nextBacklogs ?? '')) changedCertBoundFields.push('backlogs');

  const nextVersionNumber = (existing?.current_version_number || 0) + 1;

  const semesterRecord = await prisma.$transaction(async (tx) => {
    let semRecord = existing;
    let version;

    if (existing) {
      version = await tx.academic_semester_record_versions.create({
        data: {
          academic_semester_record_id: semRecord.id,
          version_number: nextVersionNumber,
          cgpa: nextCgpa,
          backlogs: nextBacklogs,
          change_reason: payload.changeReason || null,
          changed_by: actorUserId,
        },
      });
    } else {
      // Same INSERT-then-UPDATE bug as upsertAcademicRecord above (see the comment
      // there): trg_assert_academic_semester_current_version is the identical deferred
      // CONSTRAINT TRIGGER pattern applied to this sibling table, so creating a semester
      // record without current_version_id set in the same INSERT always fails at COMMIT.
      const versionId = crypto.randomUUID();
      semRecord = await tx.academic_semester_records.create({
        data: {
          id: crypto.randomUUID(),
          academic_record_id: academicRecord.id,
          semester_number: Number(semesterNumber),
          cgpa: nextCgpa,
          backlogs: nextBacklogs,
          status: nextStatus,
          current_version_number: 1,
          current_version_id: versionId,
        },
      });
      version = await tx.academic_semester_record_versions.create({
        data: {
          id: versionId,
          academic_semester_record_id: semRecord.id,
          version_number: 1,
          cgpa: nextCgpa,
          backlogs: nextBacklogs,
          change_reason: payload.changeReason || null,
          changed_by: actorUserId,
        },
      });
    }

    const updated = await tx.academic_semester_records.update({
      where: { id: semRecord.id },
      data: {
        cgpa: nextCgpa,
        backlogs: nextBacklogs,
        status: nextStatus,
        current_version_number: version.version_number,
        current_version_id: version.id,
      },
    });

    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'ACADEMIC_SEMESTER_RECORD_UPDATED',
        entityType: 'academic_semester_records',
        entityId: updated.id,
        newValue: { versionNumber: version.version_number, changedCertBoundFields },
        req,
      },
      tx,
    );

    return updated;
  });

  const affectedCertificateVersionIds =
    changedCertBoundFields.length > 0
      ? await ImpactAnalysisService.findAffectedCertificateVersions(studentId, changedCertBoundFields)
      : [];

  return { semesterRecord, affectedCertificateVersionIds };
}

// Additive: upsertAcademicRecord/upsertSemesterRecord existed as write-only endpoints
// with no way to read back what was already saved, which meant the edit form had
// nothing to pre-fill.
async function getAcademicRecord(institutionId, studentId) {
  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }
  const record = await prisma.academic_records.findUnique({ where: { student_id: studentId } });
  const semesters = record
    ? await prisma.academic_semester_records.findMany({
        where: { academic_record_id: record.id },
        orderBy: { semester_number: 'asc' },
      })
    : [];
  return { record, semesters };
}

module.exports = { upsertAcademicRecord, upsertSemesterRecord, getAcademicRecord };
