/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { hashPassword } = require('../lib/password');
const { buildLoginId, generateTempPassword } = require('../lib/idGen');
const { recordAudit } = require('../lib/audit');
const AppError = require('../utils/AppError');

const CREATABLE_ROLES = ['ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'];

// Institution Admin can add Academic Manager / Placement Officer users.
// Institution identity is always the authenticated admin's own institution: never a
// client-supplied institution ID.
async function createInstitutionUser({ institutionId, name, phone, role }, actorUserId, req) {
  if (!name || !CREATABLE_ROLES.includes(role)) {
    throw new AppError(
      'VALIDATION_ERROR',
      `name is required and role must be one of: ${CREATABLE_ROLES.join(', ')}.`,
      400,
    );
  }

  const institution = await prisma.institutions.findUnique({ where: { id: institutionId } });
  if (!institution) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Institution not found.', 404);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const institutionSlug = institution.institution_code.toLowerCase();

  // An institution's first Academic Manager/Placement Officer gets the clean
  // login form; a same-role login_id collision (this institution's 2nd+ hire in that
  // role) retries with an incrementing numeric suffix instead of failing outright. Capped
  // at a small number of attempts: a genuine, non-collision failure should surface, not
  // loop forever.
  let user;
  for (let attempt = 0; ; attempt += 1) {
    const loginId = buildLoginId(role, institutionSlug, attempt > 0 ? String(attempt + 1) : '');
    try {
      user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.users.create({
          data: {
            login_id: loginId,
            display_name: name,
            phone: phone || null,
            password_hash: passwordHash,
            status: 'ACTIVE',
            force_password_reset: true,
          },
        });

        await tx.institution_users.create({
          data: {
            institution_id: institution.id,
            user_id: createdUser.id,
            role,
            status: 'ACTIVE',
          },
        });

        await recordAudit(
          {
            actorType: 'INSTITUTION_USER',
            actorId: actorUserId,
            institutionId: institution.id,
            action: 'INSTITUTION_USER_CREATED',
            entityType: 'institution_users',
            entityId: createdUser.id,
            newValue: { role, loginId: createdUser.login_id },
            req,
          },
          tx,
        );

        return createdUser;
      });
      break;
    } catch (err) {
      if (err.code === 'P2002' && attempt < 20) continue;
      if (err.code === 'P2002') {
        throw new AppError('VALIDATION_ERROR', 'Could not generate a unique login identifier for this user. Try again.', 409);
      }
      throw err;
    }
  }

  return { id: user.id, loginId: user.login_id, role, tempPassword };
}

const SETTABLE_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'];

// Additive: createInstitutionUser previously had no way to list what it had already
// created; StaffPage.tsx was create-only as a result.
async function listInstitutionUsers(institutionId) {
  const rows = await prisma.institution_users.findMany({
    where: { institution_id: institutionId, role: { in: CREATABLE_ROLES } },
    include: { users: true },
    orderBy: { created_at: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id,
    loginId: r.users.login_id,
    displayName: r.users.display_name,
    phone: r.users.phone,
    role: r.role,
    status: r.status,
    createdAt: r.created_at,
  }));
}

// Same pattern as StudentService.setStudentStatus: institution_users.status is what
// AuthService.resolveUserRole actually checks at login (status: 'ACTIVE'), so setting
// it non-ACTIVE is what actually blocks the account, not just a display flag. Mirrored
// onto users.status too and any live sessions revoked, exactly like the student version.
async function setInstitutionUserStatus(institutionId, institutionUserId, status, actorUserId, req) {
  if (!SETTABLE_STATUSES.includes(status)) {
    throw new AppError('VALIDATION_ERROR', `status must be one of: ${SETTABLE_STATUSES.join(', ')}.`, 400);
  }
  const row = await prisma.institution_users.findFirst({
    where: { id: institutionUserId, institution_id: institutionId, role: { in: CREATABLE_ROLES } },
  });
  if (!row) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Institution user not found.', 404);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.institution_users.update({ where: { id: row.id }, data: { status } });
    await tx.users.update({ where: { id: row.user_id }, data: { status } });
    if (status !== 'ACTIVE') {
      await tx.user_sessions.updateMany({
        where: { user_id: row.user_id, revoked_at: null },
        data: { revoked_at: new Date(), revoked_reason: 'INSTITUTION_STAFF_STATUS_CHANGE' },
      });
    }
    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'INSTITUTION_USER_STATUS_CHANGED',
        entityType: 'institution_users',
        entityId: row.id,
        oldValue: { status: row.status },
        newValue: { status },
        req,
      },
      tx,
    );
    return result;
  });

  return { id: updated.id, status: updated.status };
}

module.exports = { createInstitutionUser, listInstitutionUsers, setInstitutionUserStatus };
