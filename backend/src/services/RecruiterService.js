/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { hashPassword } = require('../lib/password');
const { slugify, generateTempPassword, generateShortCode } = require('../lib/idGen');
const { recordAudit } = require('../lib/audit');
const AppError = require('../utils/AppError');

// Super Admin adds a recruiter using company name, HR name, HR phone, and
// official website. System creates the recruiter account + temp password; first login
// requires reset. login_id convention mirrors institutions/students since none is
// specified for recruiters either.
async function createRecruiter({ organizationName, hrName, hrPhone, officialWebsite }, actorUserId, req) {
  if (!organizationName || !hrName) {
    throw new AppError('VALIDATION_ERROR', 'organizationName and hrName are required.', 400);
  }

  const slug = slugify(organizationName);
  if (!slug) {
    throw new AppError('VALIDATION_ERROR', 'organizationName must contain at least one alphanumeric character.', 400);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const recruiter = await tx.recruiters.create({
        data: {
          organization_name: organizationName,
          hr_name: hrName,
          hr_phone: hrPhone || null,
          official_website: officialWebsite || null,
          // Same reasoning as institutions: no described PENDING -> ACTIVE transition
          // exists, so create ACTIVE immediately.
          status: 'ACTIVE',
        },
      });

      const hrUser = await tx.users.create({
        data: {
          // Short org code (see generateShortCode) rather than the full org-name slug:
          // same reasoning as institution staff logins.
          login_id: `hr.${generateShortCode(slug)}@blockcred.in`,
          display_name: hrName,
          phone: hrPhone || null,
          password_hash: passwordHash,
          status: 'ACTIVE',
          force_password_reset: true,
        },
      });

      await tx.recruiter_users.create({
        data: { recruiter_id: recruiter.id, user_id: hrUser.id, role: 'RECRUITER', status: 'ACTIVE' },
      });

      await recordAudit(
        {
          actorType: 'PLATFORM_ADMIN',
          actorId: actorUserId,
          action: 'RECRUITER_CREATED',
          entityType: 'recruiters',
          entityId: recruiter.id,
          newValue: { organizationName },
          req,
        },
        tx,
      );

      return { recruiter, hrUser };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError('VALIDATION_ERROR', 'A recruiter with this organization name already exists.', 409);
    }
    throw err;
  }

  return {
    recruiter: {
      id: result.recruiter.id,
      organizationName: result.recruiter.organization_name,
      status: result.recruiter.status,
    },
    hrUser: { id: result.hrUser.id, loginId: result.hrUser.login_id, tempPassword },
  };
}

module.exports = { createRecruiter };
