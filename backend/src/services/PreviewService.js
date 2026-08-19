const prisma = require('../lib/prisma');
const WebPService = require('./WebPService');
const QRService = require('./QRService');
const r2 = require('../lib/storage/r2');
const { mergeManualFieldValues } = require('../lib/manualFieldValues');
const AppError = require('../utils/AppError');

const PREVIEW_CERTIFICATE_ID = 'PREVIEW';

async function loadBackgroundPngBuffer(template) {
  if (!template.storage_object_id) return undefined;
  const storageObject = await prisma.storage_objects.findUnique({ where: { id: template.storage_object_id } });
  if (!storageObject) return undefined;
  return r2.download(storageObject.bucket, storageObject.object_key);
}

// Realistic, clearly-fictional sample data for a template-design-time preview — no real
// student exists yet at this point in the workflow. Same shape as the real fieldValues
// object ArtifactService/previewCertificate build, so the preview "resembles final
// rendering closely" per SRS §71.9 even before any student is issued a certificate
// against this template.
const SAMPLE_FIELD_VALUES = {
  name: 'Ananya Bhattacharya',
  student_identifier: '2023CS047',
  qualification: 'Master of Computer Applications',
  course: 'MCA',
  specialization: null,
  semester: 4,
  cgpa: '8.7',
  backlogs: 0,
  graduation_year: new Date().getFullYear(),
};

// SRS §71.9/§78.6 (FROZEN): "Preview is mandatory before real certificate issuance...
// fetch current database data... render preview... uses the same rendering logic as
// final generation... does not create certificate IDs, certificate records, blockchain
// transactions, IPFS objects, or real QR credentials." Reuses the exact field-value
// shape ArtifactService.processCertificateArtifacts builds from a persisted
// certificate_snapshots row (SnapshotService.buildSnapshot), but reads directly from the
// student's *current* academic record instead — a preview has no certificate_version to
// snapshot against, and must reflect live data, not a frozen one (§71.9: "fetch current
// database data").
async function previewCertificate(institutionId, { studentId, templateId }) {
  if (!studentId || !templateId) {
    throw new AppError('VALIDATION_ERROR', 'studentId and templateId are required.', 400);
  }

  const student = await prisma.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }

  const template = await prisma.certificate_templates.findFirst({ where: { id: templateId, institution_id: institutionId } });
  if (!template) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Template not found.', 404);
  }

  const academicRecord = await prisma.academic_records.findUnique({ where: { student_id: studentId } });
  if (!academicRecord || !academicRecord.current_version_id) {
    throw new AppError('VALIDATION_ERROR', 'Student has no academic record to preview a certificate from.', 400);
  }
  const academicRecordVersion = await prisma.academic_record_versions.findUnique({
    where: { id: academicRecord.current_version_id },
  });

  const institution = await prisma.institutions.findUnique({ where: { id: institutionId } });
  const templateFields = await prisma.template_fields.findMany({ where: { template_id: templateId } });

  const [qualification, course, specialization] = await Promise.all([
    prisma.qualification_catalog.findUnique({ where: { id: academicRecordVersion.qualification_id } }),
    prisma.course_catalog.findUnique({ where: { id: academicRecordVersion.course_id } }),
    academicRecordVersion.specialization_id
      ? prisma.specialization_catalog.findUnique({ where: { id: academicRecordVersion.specialization_id } })
      : Promise.resolve(null),
  ]);

  const studentName = [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ');
  const fieldValues = mergeManualFieldValues(templateFields, {
    qualification: qualification?.name || null,
    course: course?.name || null,
    specialization: specialization?.name || null,
    student_identifier: student.student_identifier,
    semester: academicRecordVersion.current_semester,
    cgpa: academicRecordVersion.cgpa !== null ? Number(academicRecordVersion.cgpa).toFixed(1) : undefined,
    backlogs: academicRecordVersion.backlogs,
    graduation_year: academicRecordVersion.graduation_year,
    institution_name: institution.name,
    ...Object.fromEntries(
      templateFields.filter((f) => f.field_key === 'name').map((f) => [f.field_key, studentName]),
    ),
  });

  // Placeholder only — never a real, resolvable certificate ID or verification URL
  // (SRS §71.9: "The QR shown in preview is only a placeholder").
  const qrPngBuffer = await QRService.generateQrPng(PREVIEW_CERTIFICATE_ID);
  const backgroundPngBuffer = await loadBackgroundPngBuffer(template);

  const webpBuffer = await WebPService.renderVerificationWebp({
    template,
    templateFields,
    fieldValues,
    certificateId: PREVIEW_CERTIFICATE_ID,
    qrPngBuffer,
    backgroundPngBuffer,
    includeWatermark: false,
  });

  // §71.1 makes an uploaded background optional — a template can be ACTIVE and issued
  // against without one, in which case ArtifactService/WebPService both correctly fall
  // back to a blank page. That's a legitimate (if unusual) design choice, not a rendering
  // bug, but issuing against it without any signal looks exactly like a bug from the
  // institution admin's side — surfaced here so it's caught at preview time, before a
  // real (immutable, un-editable) certificate gets issued without the intended artwork.
  const warnings = [];
  if (!template.storage_object_id) {
    warnings.push(
      'This certificate design has no background image uploaded — certificates issued with it will render on a blank page. Upload a background under Certificate designs first if that\'s not intended.',
    );
  }

  // No storage_objects/certificate_artifacts/certificates/certificate_versions row is
  // ever created here — returned inline as base64 rather than uploaded anywhere, per the
  // frozen "Preview does not create... IPFS objects" constraint.
  return {
    previewImageBase64: webpBuffer.toString('base64'),
    contentType: 'image/webp',
    studentId,
    templateId,
    warnings,
  };
}

// Additive endpoint (not in SRS §87's frozen list, same class of addition as
// StatsService/PlatformAdminService — read-only, no schema change, no persisted rows).
// Fills a real gap: §71.9's "preview is mandatory... uses the same rendering logic as
// final generation" assumes a student already exists to preview against, but the
// template-design workflow (§32 of the frontend build spec) needs a full A4 preview
// with the QR/verification group and sample data *before* any student or issuance
// exists at all. Reuses the exact same WebPService renderer real issuance uses, so this
// preview is pixel-accurate to what a real certificate will look like — just with
// fictional sample data and a placeholder QR, identical in spirit to previewCertificate
// above.
async function previewTemplateSample(institutionId, templateId) {
  const template = await prisma.certificate_templates.findFirst({ where: { id: templateId, institution_id: institutionId } });
  if (!template) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Template not found.', 404);
  }

  const institution = await prisma.institutions.findUnique({ where: { id: institutionId } });
  const templateFields = await prisma.template_fields.findMany({ where: { template_id: templateId } });

  const fieldValues = mergeManualFieldValues(templateFields, {
    ...SAMPLE_FIELD_VALUES,
    institution_name: institution.name,
  });

  const qrPngBuffer = await QRService.generateQrPng(PREVIEW_CERTIFICATE_ID);
  const backgroundPngBuffer = await loadBackgroundPngBuffer(template);

  const webpBuffer = await WebPService.renderVerificationWebp({
    template,
    templateFields,
    fieldValues,
    certificateId: PREVIEW_CERTIFICATE_ID,
    qrPngBuffer,
    backgroundPngBuffer,
    includeWatermark: false,
  });

  return { previewImageBase64: webpBuffer.toString('base64'), contentType: 'image/webp', templateId };
}

module.exports = { previewCertificate, previewTemplateSample };
