/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { hashPassword } = require('../lib/password');
const { generateTempPassword } = require('../lib/idGen');
const { recordAudit } = require('../lib/audit');
const ImpactAnalysisService = require('./ImpactAnalysisService');
const RevocationService = require('./RevocationService');
const AppError = require('../utils/AppError');

const REVOCABLE_STATUSES = ['ISSUED', 'VALID'];

async function registerStudent(institutionId, payload, actorUserId, req) {
  const { firstName, middleName, lastName, email, phone, dateOfBirth } = payload || {};
  if (!payload?.studentIdentifier || !firstName || !email) {
    throw new AppError('VALIDATION_ERROR', 'studentIdentifier, firstName, and email are required.', 400);
  }
  // Stored uppercase so it's a single canonical form regardless of how it was typed
  // (roll numbers get entered inconsistently in practice). Any consumer that needs a
  // different case (e.g. the ZKP module hashing a witness) lowercases it on their own side
  // rather than this being stored lowercase and every display path having to re-uppercase.
  const studentIdentifier = payload.studentIdentifier.trim().toUpperCase();

  const institution = await prisma.institutions.findUnique({ where: { id: institutionId } });
  if (!institution) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Institution not found.', 404);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  let student;
  try {
    student = await prisma.$transaction(async (tx) => {
      const user = await tx.users.create({
        data: {
          // Email is required and already globally unique (users.email UNIQUE); using it
          // directly as the login ID gives students something they'll actually
          // remember, instead of the old st.<id>.<institution-slug>@blockcred.in form.
          login_id: email,
          display_name: [firstName, middleName, lastName].filter(Boolean).join(' '),
          email: email || null,
          phone: phone || null,
          password_hash: passwordHash,
          status: 'ACTIVE',
          force_password_reset: true,
        },
      });

      const createdStudent = await tx.students.create({
        data: {
          institution_id: institutionId,
          user_id: user.id,
          student_identifier: studentIdentifier,
          first_name: firstName,
          middle_name: middleName || null,
          last_name: lastName || null,
          email: email || null,
          phone: phone || null,
          date_of_birth: dateOfBirth ? new Date(dateOfBirth) : null,
          status: 'ACTIVE',
        },
      });

      await recordAudit(
        {
          actorType: 'INSTITUTION_USER',
          actorId: actorUserId,
          institutionId,
          action: 'STUDENT_REGISTERED',
          entityType: 'students',
          entityId: createdStudent.id,
          newValue: { studentIdentifier },
          req,
        },
        tx,
      );

      return { ...createdStudent, loginId: user.login_id };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      // users.email and users.login_id are UNIQUE platform-wide (one shared identity
      // table backs every portal's login); students.student_identifier is only unique
      // per institution. All three funnel through the same P2002 here, so err.meta.target
      // (Prisma's actual violated-column list) decides the real cause instead of always
      // blaming "identifier already exists," which was actively misleading when the real
      // conflict was a reused email address, not a same-institution duplicate.
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target || '');
      if (target.includes('email')) {
        throw new AppError(
          'VALIDATION_ERROR',
          'This email address is already used by another account on the platform (a student, staff member, or recruiter elsewhere). Use a different email, or leave it blank.',
          409,
        );
      }
      throw new AppError('VALIDATION_ERROR', 'A student with this identifier already exists at this institution.', 409);
    }
    throw err;
  }

  return {
    id: student.id,
    studentIdentifier: student.student_identifier,
    firstName: student.first_name,
    loginId: student.loginId,
    tempPassword,
  };
}

async function listStudents(institutionId) {
  return prisma.students.findMany({
    where: { institution_id: institutionId },
    orderBy: { created_at: 'desc' },
  });
}

async function getStudent(institutionId, studentId) {
  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }
  return student;
}

// Only non-certificate-bound profile fields (email, phone). Name changes are
// certificate-bound (student_name appears in certificate_snapshots) and are handled
// separately so ImpactAnalysisService is always consulted for them.
async function updateStudentContactInfo(institutionId, studentId, { email, phone }, actorUserId, req) {
  const student = await getStudent(institutionId, studentId);

  let updated;
  try {
    updated = await prisma.students.update({
      where: { id: student.id },
      data: {
        ...(email !== undefined ? { email } : {}),
        ...(phone !== undefined ? { phone } : {}),
      },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError(
        'VALIDATION_ERROR',
        'This email address is already used by another account on the platform (a student, staff member, or recruiter elsewhere).',
        409,
      );
    }
    throw err;
  }

  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: 'STUDENT_CONTACT_UPDATED',
    entityType: 'students',
    entityId: student.id,
    oldValue: { email: student.email, phone: student.phone },
    newValue: { email: updated.email, phone: updated.phone },
    req,
  });

  return updated;
}

// Certificate-bound: name changes require impact analysis.
async function updateStudentName(institutionId, studentId, { firstName, middleName, lastName }, actorUserId, req) {
  const student = await getStudent(institutionId, studentId);

  const updated = await prisma.students.update({
    where: { id: student.id },
    data: {
      ...(firstName !== undefined ? { first_name: firstName } : {}),
      ...(middleName !== undefined ? { middle_name: middleName } : {}),
      ...(lastName !== undefined ? { last_name: lastName } : {}),
    },
  });

  const affectedCertificateVersionIds = await ImpactAnalysisService.findAffectedCertificateVersions(student.id, [
    'student_name',
  ]);

  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: 'STUDENT_NAME_UPDATED',
    entityType: 'students',
    entityId: student.id,
    oldValue: { firstName: student.first_name, middleName: student.middle_name, lastName: student.last_name },
    newValue: { firstName: updated.first_name, middleName: updated.middle_name, lastName: updated.last_name },
    req,
  });

  return { student: updated, affectedCertificateVersionIds };
}

// Additive: an Academic Manager had no way to reset a student's password at all if
// they forgot it, anywhere in the app. Same mechanics as
// PlatformAdminService.resetUserPassword (temp password, forced reset, session
// revocation), reimplemented here rather than reused so the audit trail correctly
// attributes this to the institution actor (actorType INSTITUTION_USER) instead of
// PLATFORM_ADMIN, and so tenant isolation (student must belong to this institution) is
// enforced before touching anything.
async function resetStudentPassword(institutionId, studentId, actorUserId, req) {
  const student = await prisma.students.findFirst({
    where: { id: studentId, institution_id: institutionId },
    include: { users: true },
  });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }
  if (!student.user_id || !student.users) {
    throw new AppError('VALIDATION_ERROR', 'This student has no login account.', 400);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  await prisma.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: student.user_id },
      data: { password_hash: passwordHash, force_password_reset: true },
    });
    await tx.user_sessions.updateMany({
      where: { user_id: student.user_id, revoked_at: null },
      data: { revoked_at: new Date(), revoked_reason: 'INSTITUTION_PASSWORD_RESET' },
    });
    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'STUDENT_PASSWORD_RESET',
        entityType: 'students',
        entityId: student.id,
        req,
      },
      tx,
    );
  });

  return { loginId: student.users.login_id, tempPassword };
}

const SETTABLE_STUDENT_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'];

// Additive: there was no way to remove/deactivate a student either. A hard DELETE
// isn't viable once a student has an academic record or certificate (both reference
// students.id with ON DELETE RESTRICT) and would destroy certificate history for a
// real credential-issuance record. Status is set to DISABLED instead (same
// soft-removal pattern PlatformAdminService already uses for institutions/recruiters),
// which also disables the student's own login (users.status), not just their roster
// entry, and revokes any active session immediately.
async function setStudentStatus(institutionId, studentId, status, actorUserId, req) {
  if (!SETTABLE_STUDENT_STATUSES.includes(status)) {
    throw new AppError('VALIDATION_ERROR', `status must be one of: ${SETTABLE_STUDENT_STATUSES.join(', ')}.`, 400);
  }
  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.students.update({ where: { id: student.id }, data: { status } });
    if (student.user_id) {
      await tx.users.update({ where: { id: student.user_id }, data: { status } });
      if (status !== 'ACTIVE') {
        await tx.user_sessions.updateMany({
          where: { user_id: student.user_id, revoked_at: null },
          data: { revoked_at: new Date(), revoked_reason: 'INSTITUTION_STUDENT_STATUS_CHANGE' },
        });
      }
    }
    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'STUDENT_STATUS_CHANGED',
        entityType: 'students',
        entityId: student.id,
        oldValue: { status: student.status },
        newValue: { status },
        req,
      },
      tx,
    );
    return result;
  });

  return { id: updated.id, status: updated.status };
}

// Additive: "remove a student" can't mean a real SQL DELETE: students.id is
// referenced by academic_records/certificates with ON DELETE RESTRICT, and
// certificates/their blockchain anchors must never become deletable. So this is the
// closest honest equivalent: permanently revoke every certificate this student holds
// (same permanent, on-chain-aware revocation every other revoke path uses) and
// disable their login for good. Unlike setStudentStatus, it deliberately has no
// reverse/"re-enable" direction.
async function removeStudent(institutionId, studentId, actorUserId, req) {
  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }

  const certificates = await prisma.certificates.findMany({ where: { student_id: studentId } });
  let revokedCount = 0;
  for (const certificate of certificates) {
    const version = certificate.current_version_id
      ? await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } })
      : null;
    if (!version || !REVOCABLE_STATUSES.includes(version.status)) continue;
    await RevocationService.revokeCertificate(
      institutionId,
      certificate.certificate_id,
      { reasonCode: 'ADMINISTRATIVE_REVOCATION', reasonText: 'Student removed from the institution roster.' },
      actorUserId,
      req,
    );
    revokedCount += 1;
  }

  await setStudentStatus(institutionId, studentId, 'DISABLED', actorUserId, req);

  return { id: studentId, status: 'DISABLED', revokedCertificateCount: revokedCount };
}

module.exports = {
  registerStudent,
  listStudents,
  getStudent,
  updateStudentContactInfo,
  updateStudentName,
  resetStudentPassword,
  setStudentStatus,
  removeStudent,
};
