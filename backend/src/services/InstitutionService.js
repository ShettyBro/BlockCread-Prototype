/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { hashPassword } = require('../lib/password');
const { slugify, buildLoginId, generateTempPassword, generateInstitutionCode } = require('../lib/idGen');
const KeyService = require('./KeyService');
const { recordAudit } = require('../lib/audit');
const AppError = require('../utils/AppError');

// Super Admin adds an institution using institution name, institution
// administrator name and phone. The system generates a login identifier, a temporary
// password, and the institution-specific ECDSA signing identity. First-login reset
// is mandatory (users.force_password_reset).
async function createInstitution({ name, adminName, phone }, actorUserId, req) {
  if (!name || !adminName) {
    throw new AppError('VALIDATION_ERROR', 'name and adminName are required.', 400);
  }

  const slug = slugify(name);
  if (!slug) {
    throw new AppError('VALIDATION_ERROR', 'name must contain at least one alphanumeric character.', 400);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  const institutionCode = generateInstitutionCode(slug);

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const institution = await tx.institutions.create({
        data: {
          institution_code: institutionCode,
          name,
          slug,
          // No "pending approval" transition exists once an institution is created by
          // Super Admin with an immediately-usable admin account, so the institution is
          // created ACTIVE rather than left at the SQL default PENDING (which has no
          // path back to ACTIVE).
          status: 'ACTIVE',
        },
      });

      const key = await KeyService.generateInstitutionKey(institution.id, tx);

      const adminUser = await tx.users.create({
        data: {
          // Short institution_code (not the full slug): see generateInstitutionCode.
          login_id: buildLoginId('INSTITUTION_ADMIN', institutionCode.toLowerCase()),
          display_name: adminName,
          phone: phone || null,
          password_hash: passwordHash,
          status: 'ACTIVE',
          force_password_reset: true,
        },
      });

      await tx.institution_users.create({
        data: {
          institution_id: institution.id,
          user_id: adminUser.id,
          role: 'INSTITUTION_ADMIN',
          status: 'ACTIVE',
        },
      });

      await recordAudit(
        {
          actorType: 'PLATFORM_ADMIN',
          actorId: actorUserId,
          institutionId: institution.id,
          action: 'INSTITUTION_CREATED',
          entityType: 'institutions',
          entityId: institution.id,
          newValue: { name, slug, institutionCode: institution.institution_code },
          req,
        },
        tx,
      );

      return { institution, adminUser, keyId: key.id };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError('VALIDATION_ERROR', 'An institution with this name already exists.', 409);
    }
    throw err;
  }

  return {
    institution: {
      id: result.institution.id,
      institutionCode: result.institution.institution_code,
      name: result.institution.name,
      slug: result.institution.slug,
      status: result.institution.status,
    },
    admin: {
      id: result.adminUser.id,
      loginId: result.adminUser.login_id,
      tempPassword,
    },
  };
}

module.exports = { createInstitution };
