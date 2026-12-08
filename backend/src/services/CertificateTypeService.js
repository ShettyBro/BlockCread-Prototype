/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const { mapDbConstraintError } = require('../utils/dbError');
const AppError = require('../utils/AppError');

async function createCertificateType(institutionId, payload, actorUserId, req) {
  const { category, name, description, fieldDefinitions } = payload || {};
  if (!category || !name) {
    throw new AppError('VALIDATION_ERROR', 'category and name are required.', 400);
  }

  let certificateType;
  try {
    certificateType = await prisma.$transaction(async (tx) => {
      const createdType = await tx.certificate_types.create({
        data: {
          institution_id: institutionId,
          category,
          name,
          description: description || null,
          status: 'DRAFT',
          created_by: actorUserId,
        },
      });

      for (const fd of fieldDefinitions || []) {
        await tx.certificate_type_fields.create({
          data: {
            certificate_type_id: createdType.id,
            field_definition_id: fd.fieldDefinitionId,
            required: fd.required !== false,
            source_scope: fd.sourceScope || {},
          },
        });
      }

      await recordAudit(
        {
          actorType: 'INSTITUTION_USER',
          actorId: actorUserId,
          institutionId,
          action: 'CERTIFICATE_TYPE_CREATED',
          entityType: 'certificate_types',
          entityId: createdType.id,
          newValue: { name, category },
          req,
        },
        tx,
      );

      return createdType;
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError('VALIDATION_ERROR', 'A certificate type with this name already exists at this institution.', 409);
    }
    const mapped = mapDbConstraintError(err, 'Invalid field definition reference.');
    if (mapped) throw mapped;
    throw err;
  }

  return certificateType;
}

async function listCertificateTypes(institutionId) {
  return prisma.certificate_types.findMany({
    where: { institution_id: institutionId },
    include: { certificate_type_fields: { include: { credential_field_definitions: true } } },
    orderBy: { created_at: 'desc' },
  });
}

const SETTABLE_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'];

// No downstream service currently reads/enforces this status: kept anyway so the
// template/issuance dropdowns (which only offer ACTIVE options, matching how templates
// themselves already work) have something real to filter on rather than showing every
// type an institution has ever drafted.
async function setCertificateTypeStatus(institutionId, certificateTypeId, status, actorUserId, req) {
  if (!SETTABLE_STATUSES.includes(status)) {
    throw new AppError('VALIDATION_ERROR', `status must be one of: ${SETTABLE_STATUSES.join(', ')}.`, 400);
  }
  const existing = await prisma.certificate_types.findFirst({ where: { id: certificateTypeId, institution_id: institutionId } });
  if (!existing) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate type not found.', 404);
  }
  const updated = await prisma.certificate_types.update({ where: { id: existing.id }, data: { status } });
  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: 'CERTIFICATE_TYPE_STATUS_CHANGED',
    entityType: 'certificate_types',
    entityId: existing.id,
    oldValue: { status: existing.status },
    newValue: { status },
    req,
  });
  return updated;
}

module.exports = { createCertificateType, listCertificateTypes, setCertificateTypeStatus };
