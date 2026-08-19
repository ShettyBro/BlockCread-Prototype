const sharp = require('sharp');
const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const { mapDbConstraintError } = require('../utils/dbError');
const AppError = require('../utils/AppError');
const r2 = require('../lib/storage/r2');
const { artifactHash } = require('../lib/crypto/hash');

const VERIFICATION_FIELD_TYPES = ['QR_CODE', 'CERTIFICATE_ID'];

// SRS §71.1 (Locked): "PNG only, maximum file size: 2 MB, explicit minimum and maximum
// pixel dimensions, controlled A4 portrait or A4 landscape aspect ratio, original template
// resolution preserved for final PDF rendering." §71.1 never gives the exact min/max pixel
// numbers, and §87.5 (also Locked) never lists an endpoint for this upload at all — a real
// contradiction between two locked sections. Resolving it per the project's own gap
// process: the endpoint below is the minimum reasonable addition needed to satisfy §71.1,
// and these two bounds are the minimum reasonable numbers to satisfy "explicit minimum
// and maximum pixel dimensions" — generous enough to comfortably cover common print
// resolutions (a 300 DPI A4 page is ~2480x3508) while
// still rejecting degenerate uploads (a 1x1 pixel image, or a pathological multi-megapixel
// decompression-bomb-style PNG that would also blow past the 2MB cap in practice anyway).
const MAX_BACKGROUND_BYTES = 2 * 1024 * 1024;
const MIN_BACKGROUND_DIMENSION_PX = 600;
const MAX_BACKGROUND_DIMENSION_PX = 6000;

// SRS §12/§78.5: PNG storage itself is M5 — this milestone only scaffolds template
// metadata + field/group structure. Field-count and QR+ID-group rules are enforced by
// the DB's own triggers (trg_validate_active_template_structure,
// trg_validate_template_field_reference) on activation, not duplicated here.
async function createTemplate(institutionId, payload, actorUserId, req) {
  const { name, description, category, certificateTypeId, widthPx, heightPx, orientation, fields } = payload || {};
  if (!name || !widthPx || !heightPx || !orientation) {
    throw new AppError('VALIDATION_ERROR', 'name, widthPx, heightPx, and orientation are required.', 400);
  }
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'At least one field is required.', 400);
  }

  const aspectRatio = Number((widthPx / heightPx).toFixed(6));

  let template;
  try {
    template = await prisma.$transaction(async (tx) => {
      const createdTemplate = await tx.certificate_templates.create({
        data: {
          institution_id: institutionId,
          name,
          description: description || null,
          category: category || 'OTHER',
          certificate_type_id: certificateTypeId || null,
          width_px: widthPx,
          height_px: heightPx,
          aspect_ratio: aspectRatio,
          orientation,
          status: 'DRAFT',
          created_by: actorUserId,
        },
      });

      let verificationGroupId = null;
      if (fields.some((f) => VERIFICATION_FIELD_TYPES.includes(f.fieldType))) {
        const group = await tx.template_groups.create({
          data: { template_id: createdTemplate.id, group_type: 'VERIFICATION' },
        });
        verificationGroupId = group.id;
      }

      for (const field of fields) {
        const isVerificationField = VERIFICATION_FIELD_TYPES.includes(field.fieldType);
        // The frozen schema has no dedicated column for a MANUAL text field's fixed
        // value (only `data_source` for DATA_BOUND fields) — a real SRS-vs-SQL gap.
        // `formatting` JSONB already exists in the frozen schema as an extensible
        // metadata bucket, so a manual value is stored there rather than inventing a
        // new column. ArtifactService/PreviewService read it back the same way.
        const isManualText = field.fieldType === 'TEXT' && field.inputMode === 'MANUAL';
        await tx.template_fields.create({
          data: {
            template_id: createdTemplate.id,
            field_key: field.fieldKey,
            field_type: field.fieldType,
            input_mode: field.fieldType === 'TEXT' ? field.inputMode : null,
            x: field.x,
            y: field.y,
            width: field.width ?? null,
            height: field.height ?? null,
            font: field.font ?? null,
            font_size: field.fontSize ?? null,
            alignment: field.alignment ?? null,
            italic: field.italic || false,
            underline: field.underline || false,
            required: field.required !== false,
            data_source: field.inputMode === 'DATA_BOUND' ? field.dataSource : null,
            credential_field_definition_id: field.inputMode === 'DATA_BOUND' ? field.credentialFieldDefinitionId : null,
            group_id: isVerificationField ? verificationGroupId : null,
            group_type: isVerificationField ? 'VERIFICATION' : null,
            formatting: isManualText && field.manualText ? { manualText: field.manualText } : undefined,
          },
        });
      }

      await recordAudit(
        {
          actorType: 'INSTITUTION_USER',
          actorId: actorUserId,
          institutionId,
          action: 'TEMPLATE_CREATED',
          entityType: 'certificate_templates',
          entityId: createdTemplate.id,
          newValue: { name },
          req,
        },
        tx,
      );

      return createdTemplate;
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError('VALIDATION_ERROR', 'A template with this name/version already exists at this institution.', 409);
    }
    const mapped = mapDbConstraintError(err, 'Invalid template field definition.');
    if (mapped) throw mapped;
    throw err;
  }

  return template;
}

// Additive (not in SRS §87's frozen list): §31 of the frontend build spec implies a DRAFT
// template's field layout stays editable up to activation ("Activated templates are
// immutable... editing an activated template creates a new version" — by contrast, a
// DRAFT one isn't described as one-shot), but createTemplate only ever accepted the full
// field set once, at creation, with no way to revise it afterward. Nothing references
// template_fields.id, and template_groups is only referenced by template_fields.group_id
// (RESTRICT) — both leaf-safe to delete and recreate for a template that was never
// activated/issued against, which trg_prevent_active_template_field_changes already
// guarantees at the DB level (an ACTIVE template rejects this the same way it rejects
// patchTemplate's column changes).
async function replaceFields(institutionId, templateId, fields, actorUserId, req) {
  await getOwnedTemplate(institutionId, templateId);
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'At least one field is required.', 400);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.template_fields.deleteMany({ where: { template_id: templateId } });
      await tx.template_groups.deleteMany({ where: { template_id: templateId } });

      let verificationGroupId = null;
      if (fields.some((f) => VERIFICATION_FIELD_TYPES.includes(f.fieldType))) {
        const group = await tx.template_groups.create({ data: { template_id: templateId, group_type: 'VERIFICATION' } });
        verificationGroupId = group.id;
      }

      for (const field of fields) {
        const isVerificationField = VERIFICATION_FIELD_TYPES.includes(field.fieldType);
        const isManualText = field.fieldType === 'TEXT' && field.inputMode === 'MANUAL';
        await tx.template_fields.create({
          data: {
            template_id: templateId,
            field_key: field.fieldKey,
            field_type: field.fieldType,
            input_mode: field.fieldType === 'TEXT' ? field.inputMode : null,
            x: field.x,
            y: field.y,
            width: field.width ?? null,
            height: field.height ?? null,
            font: field.font ?? null,
            font_size: field.fontSize ?? null,
            alignment: field.alignment ?? null,
            italic: field.italic || false,
            underline: field.underline || false,
            required: field.required !== false,
            data_source: field.inputMode === 'DATA_BOUND' ? field.dataSource : null,
            credential_field_definition_id: field.inputMode === 'DATA_BOUND' ? field.credentialFieldDefinitionId : null,
            group_id: isVerificationField ? verificationGroupId : null,
            group_type: isVerificationField ? 'VERIFICATION' : null,
            formatting: isManualText && field.manualText ? { manualText: field.manualText } : undefined,
          },
        });
      }

      await recordAudit(
        {
          actorType: 'INSTITUTION_USER',
          actorId: actorUserId,
          institutionId,
          action: 'TEMPLATE_FIELDS_UPDATED',
          entityType: 'certificate_templates',
          entityId: templateId,
          req,
        },
        tx,
      );
    });
  } catch (err) {
    const mapped = mapDbConstraintError(err, 'Active templates are immutable; create a new template version instead.');
    if (mapped) throw mapped;
    throw err;
  }

  return getOwnedTemplate(institutionId, templateId);
}

// Additive (not in SRS §87's frozen list) — templates were create-only from the
// institution's own portal, with no way to browse what already exists (DRAFT or ACTIVE).
// Real gap: an institution had no way to resume an in-progress DRAFT design, or to pick
// an ACTIVE design by name rather than pasting a raw ID.
async function listTemplates(institutionId) {
  return prisma.certificate_templates.findMany({
    where: { institution_id: institutionId },
    orderBy: { created_at: 'desc' },
  });
}

// Additive — resuming a DRAFT design in the editor needs its already-saved fields, not
// just the template row itself.
async function getOwnedTemplateWithFields(institutionId, templateId) {
  const template = await getOwnedTemplate(institutionId, templateId);
  const fields = await prisma.template_fields.findMany({ where: { template_id: templateId } });
  return { ...template, fields };
}

// Additive — resuming a DRAFT needs to show the *real* uploaded background (not a
// preview with sample data baked in) so the editor canvas matches what a fresh upload
// looks like. Same short-lived signed-URL pattern already used for the verification
// WebP (R2 objects are private, never a direct public URL).
async function getBackgroundUrl(institutionId, templateId) {
  const template = await getOwnedTemplate(institutionId, templateId);
  if (!template.storage_object_id) {
    throw new AppError('RESOURCE_NOT_FOUND', 'This template has no background uploaded yet.', 404);
  }
  const storageObject = await prisma.storage_objects.findUnique({ where: { id: template.storage_object_id } });
  if (!storageObject) {
    throw new AppError('RESOURCE_NOT_FOUND', 'This template has no background uploaded yet.', 404);
  }
  const url = await r2.presignedGetUrl(storageObject.bucket, storageObject.object_key, 900);
  return { url };
}

async function getOwnedTemplate(institutionId, templateId) {
  const template = await prisma.certificate_templates.findFirst({
    where: { id: templateId, institution_id: institutionId },
  });
  if (!template) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Template not found.', 404);
  }
  return template;
}

// Only DRAFT templates are mutable (trg_prevent_active_template_mutation /
// trg_prevent_active_template_field_changes enforce this at the DB level regardless).
async function patchTemplate(institutionId, templateId, { name, description, category }, actorUserId, req) {
  await getOwnedTemplate(institutionId, templateId);

  let updated;
  try {
    updated = await prisma.certificate_templates.update({
      where: { id: templateId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(category !== undefined ? { category } : {}),
      },
    });
  } catch (err) {
    const mapped = mapDbConstraintError(err, 'Active templates are immutable; create a new template version instead.');
    if (mapped) throw mapped;
    throw err;
  }

  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: 'TEMPLATE_UPDATED',
    entityType: 'certificate_templates',
    entityId: templateId,
    req,
  });
  return updated;
}

// SRS §71.1: the institution's uploaded certificate background. Only DRAFT templates are
// mutable (trg_prevent_active_template_mutation enforces this at the DB level for
// storage_object_id specifically, same as every other template column — see that
// trigger's exact column list). Reuses the storage_objects/R2 pattern already established
// by ArtifactService.js (upsert on the deterministic object key, so a retried upload for
// the same template is idempotent rather than hitting a unique-constraint error).
async function uploadBackground(institutionId, templateId, pngBuffer, actorUserId, req) {
  const template = await getOwnedTemplate(institutionId, templateId);

  if (!pngBuffer || pngBuffer.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'A PNG file body is required.', 400);
  }
  if (pngBuffer.length > MAX_BACKGROUND_BYTES) {
    throw new AppError('VALIDATION_ERROR', `Template background exceeds the ${MAX_BACKGROUND_BYTES}-byte (2 MB) limit.`, 400);
  }

  let metadata;
  try {
    metadata = await sharp(pngBuffer).metadata();
  } catch {
    throw new AppError('VALIDATION_ERROR', 'File is not a valid image.', 400);
  }
  if (metadata.format !== 'png') {
    throw new AppError('VALIDATION_ERROR', 'Template background must be a PNG file.', 400);
  }
  const { width, height } = metadata;
  if (
    !width ||
    !height ||
    width < MIN_BACKGROUND_DIMENSION_PX ||
    height < MIN_BACKGROUND_DIMENSION_PX ||
    width > MAX_BACKGROUND_DIMENSION_PX ||
    height > MAX_BACKGROUND_DIMENSION_PX
  ) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Image dimensions must be between ${MIN_BACKGROUND_DIMENSION_PX} and ${MAX_BACKGROUND_DIMENSION_PX} pixels on each side.`,
      400,
    );
  }

  // Controlled A4 portrait/landscape aspect ratio (§71.1): reuses the template's own
  // aspect_ratio + aspect_ratio_tolerance columns (set from widthPx/heightPx at template
  // creation) rather than inventing a second, separate tolerance value — the uploaded
  // image must match the shape the institution already declared for this template.
  const imageAspectRatio = width / height;
  const templateAspectRatio = Number(template.aspect_ratio);
  const tolerance = Number(template.aspect_ratio_tolerance);
  if (Math.abs(imageAspectRatio - templateAspectRatio) > tolerance) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Image aspect ratio (${imageAspectRatio.toFixed(4)}) does not match this template's declared ${template.orientation.toLowerCase()} aspect ratio (${templateAspectRatio.toFixed(4)}).`,
      400,
    );
  }

  const objectKey = `templates/${institutionId}/${templateId}.png`;
  await r2.upload(process.env.R2_BUCKET, objectKey, pngBuffer, 'image/png');
  const sha256 = artifactHash(pngBuffer);

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const storageObject = await tx.storage_objects.upsert({
        where: { provider_bucket_object_key: { provider: 'CLOUDFLARE_R2', bucket: process.env.R2_BUCKET, object_key: objectKey } },
        create: {
          institution_id: institutionId,
          provider: 'CLOUDFLARE_R2',
          object_kind: 'TEMPLATE',
          bucket: process.env.R2_BUCKET,
          object_key: objectKey,
          content_type: 'image/png',
          size_bytes: pngBuffer.length,
          sha256,
          status: 'ACTIVE',
        },
        update: { size_bytes: pngBuffer.length, sha256, status: 'ACTIVE', deleted_at: null },
      });

      const updatedTemplate = await tx.certificate_templates.update({
        where: { id: templateId },
        data: { storage_object_id: storageObject.id },
      });

      await recordAudit(
        {
          actorType: 'INSTITUTION_USER',
          actorId: actorUserId,
          institutionId,
          action: 'TEMPLATE_BACKGROUND_UPLOADED',
          entityType: 'certificate_templates',
          entityId: templateId,
          req,
        },
        tx,
      );

      return updatedTemplate;
    });
  } catch (err) {
    const mapped = mapDbConstraintError(err, 'Active templates are immutable; create a new template version instead.');
    if (mapped) throw mapped;
    throw err;
  }

  return updated;
}

// SRS §71.8/§78.5: activation enforces (at the DB level) max 3 text fields and exactly
// one QR + one certificate-ID field.
async function activateTemplate(institutionId, templateId, actorUserId, req) {
  await getOwnedTemplate(institutionId, templateId);

  let updated;
  try {
    updated = await prisma.certificate_templates.update({ where: { id: templateId }, data: { status: 'ACTIVE' } });
  } catch (err) {
    const mapped = mapDbConstraintError(
      err,
      'Template cannot be activated: it must have at most 3 text fields and exactly one QR field and one certificate-ID field.',
    );
    if (mapped) throw mapped;
    throw err;
  }

  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: 'TEMPLATE_ACTIVATED',
    entityType: 'certificate_templates',
    entityId: templateId,
    req,
  });
  return updated;
}

// Additive (not in SRS §87's frozen list) — an ACTIVE design had no way to be taken out
// of issuance rotation short of deleting it outright (which DRAFT-only deleteTemplate
// won't do for an ACTIVE design anyway). ARCHIVED is a real, already-defined
// template_status value with nothing wired up to reach it. trg_prevent_active_template_
// mutation only guards storage_object_id/dimensions/orientation/category/name while
// status = ACTIVE — it never guards `status` itself, so this transition is safe.
// certificateService.createCertificateVersionRecord only ever selects status: 'ACTIVE'
// templates, so archiving one already stops new issuance against it with no separate
// guard needed. Reactivating (ARCHIVED -> ACTIVE) is allowed back the same way.
async function setTemplateArchived(institutionId, templateId, archived, actorUserId, req) {
  const template = await getOwnedTemplate(institutionId, templateId);
  if (template.status === 'DRAFT') {
    throw new AppError('VALIDATION_ERROR', 'A draft design must be activated first, not archived.', 400);
  }

  const updated = await prisma.certificate_templates.update({
    where: { id: templateId },
    data: { status: archived ? 'ARCHIVED' : 'ACTIVE' },
  });

  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: archived ? 'TEMPLATE_ARCHIVED' : 'TEMPLATE_REACTIVATED',
    entityType: 'certificate_templates',
    entityId: templateId,
    req,
  });
  return updated;
}

// Additive (not in SRS §87's frozen list) — only DRAFT designs are deletable, for the
// same reason only DRAFT designs are mutable at all (trg_prevent_active_template_mutation):
// issuance only ever runs against an ACTIVE template (CertificateService.
// createCertificateVersionRecord requires status: 'ACTIVE'), so a template that has never
// left DRAFT can never have a certificate_versions row referencing it — making a real
// delete (row + R2 background object) always safe, with no risk of hitting the
// ON DELETE RESTRICT FKs an ACTIVE/ARCHIVED template's history would have.
async function deleteTemplate(institutionId, templateId, actorUserId, req) {
  const template = await getOwnedTemplate(institutionId, templateId);
  if (template.status !== 'DRAFT') {
    throw new AppError('VALIDATION_ERROR', 'Only draft designs (never activated) can be deleted.', 400);
  }

  await prisma.template_fields.deleteMany({ where: { template_id: templateId } });

  if (template.storage_object_id) {
    const storageObject = await prisma.storage_objects.findUnique({ where: { id: template.storage_object_id } });
    if (storageObject) {
      await r2.deleteObject(storageObject.bucket, storageObject.object_key).catch(() => {});
      await prisma.certificate_templates.update({ where: { id: templateId }, data: { storage_object_id: null } });
      await prisma.storage_objects.delete({ where: { id: storageObject.id } });
    }
  }

  await prisma.certificate_templates.delete({ where: { id: templateId } });

  await recordAudit({
    actorType: 'INSTITUTION_USER',
    actorId: actorUserId,
    institutionId,
    action: 'TEMPLATE_DELETED',
    entityType: 'certificate_templates',
    entityId: templateId,
    req,
  });

  return { id: templateId, deleted: true };
}

module.exports = {
  createTemplate,
  getOwnedTemplate,
  getOwnedTemplateWithFields,
  getBackgroundUrl,
  listTemplates,
  patchTemplate,
  replaceFields,
  uploadBackground,
  activateTemplate,
  deleteTemplate,
  setTemplateArchived,
};
