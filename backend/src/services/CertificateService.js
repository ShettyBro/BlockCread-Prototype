const prisma = require('../lib/prisma');
const r2 = require('../lib/storage/r2');
const filebase = require('../lib/storage/filebase');
const { generateCertificateId } = require('../lib/base62');
const { recordAudit } = require('../lib/audit');
const SnapshotService = require('./SnapshotService');
const AppError = require('../utils/AppError');

// SRS §9: 10-char Base62 ID, DB-unique. Regenerate once on collision; if the retry also
// collides, this is treated as an internal error rather than looping indefinitely.
async function generateUniqueCertificateId(tx) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const candidate = generateCertificateId();
    const existing = await tx.certificates.findUnique({ where: { certificate_id: candidate } });
    if (!existing) return candidate;
  }
  throw new AppError('INTERNAL_ERROR', 'Could not generate a unique certificate ID.', 500);
}

// Shared by single-certificate issuance (this file) and BulkIssuanceService: creates the
// DRAFT certificate + GENERATING version (issuer_key_id set at creation) + current
// version sync + snapshot (snapshot_id backfilled onto the version), all the DB
// state a certificate needs before ArtifactService can run its render/hash/sign/upload/
// anchor pipeline. Does not create a background_jobs row — callers decide how the
// resulting version gets processed (a queued CERTIFICATE_ISSUANCE job for single issuance;
// bounded-concurrency inline processing for bulk issuance, per SRS §72.7/§72.10).
async function createCertificateVersionRecord(tx, { institutionId, studentId, templateId, certificateTypeId }) {
  const student = await tx.students.findFirst({ where: { id: studentId, institution_id: institutionId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }

  const template = await tx.certificate_templates.findFirst({
    where: { id: templateId, institution_id: institutionId, status: 'ACTIVE' },
  });
  if (!template) {
    throw new AppError('VALIDATION_ERROR', 'Template not found, not owned by this institution, or not ACTIVE.', 400);
  }

  const academicRecord = await tx.academic_records.findUnique({ where: { student_id: studentId } });
  if (!academicRecord || !academicRecord.current_version_id) {
    throw new AppError('VALIDATION_ERROR', 'Student has no academic record to issue a certificate from.', 400);
  }
  const academicRecordVersion = await tx.academic_record_versions.findUnique({
    where: { id: academicRecord.current_version_id },
  });

  const institution = await tx.institutions.findUnique({ where: { id: institutionId } });

  // trg_validate_issuer_key_for_generation requires issuer_key_id to already be set
  // (and ACTIVE) the moment a version is created with status GENERATING — discovered
  // only once this pipeline was actually exercised end-to-end for the first time.
  const issuerKey = await tx.institution_keys.findFirst({
    where: { institution_id: institutionId, status: 'ACTIVE' },
  });
  if (!issuerKey) {
    throw new AppError('VALIDATION_ERROR', 'Institution has no ACTIVE signing key.', 400);
  }

  const certificateId = await generateUniqueCertificateId(tx);

  const certificate = await tx.certificates.create({
    data: {
      certificate_id: certificateId,
      institution_id: institutionId,
      student_id: studentId,
      certificate_type: template.category,
      certificate_type_id: certificateTypeId || template.certificate_type_id || null,
      status: 'DRAFT',
    },
  });

  const version = await tx.certificate_versions.create({
    data: {
      certificate_id: certificate.id,
      version_number: 1,
      status: 'GENERATING',
      template_id: template.id,
      certificate_type_id: certificateTypeId || template.certificate_type_id || null,
      source_academic_record_version_id: academicRecordVersion.id,
      source_context: {},
      issuer_key_id: issuerKey.id,
    },
  });

  // trg_validate_certificate_current_version (BEFORE trigger on certificates) requires
  // certificates.status to already equal the target version's status the instant
  // current_version_id is set — the AFTER-insert sync trigger on certificate_versions
  // can't do this for us because it fires before current_version_id exists. Discovered
  // only once this path was actually exercised end-to-end.
  await tx.certificates.update({
    where: { id: certificate.id },
    data: { current_version_id: version.id, status: version.status },
  });

  const snapshot = await SnapshotService.buildSnapshot(version.id, student, institution, academicRecord, academicRecordVersion, tx);
  // trg_validate_certificate_version_validity (deferred constraint trigger) requires
  // snapshot_id to be set before the version can ever reach VALID.
  await tx.certificate_versions.update({ where: { id: version.id }, data: { snapshot_id: snapshot.id } });

  return { certificate, version, student, institution };
}

// SRS §87.5 + roadmap M4: creates DRAFT certificate + GENERATING version + snapshot +
// a QUEUED CERTIFICATE_ISSUANCE background_jobs row. The actual PDF/hash/sign/upload
// pipeline that would move this to ISSUED/VALID is dispatch logic implemented in M5 —
// this milestone only creates the durable job record SRS §87.11 idempotency: a request
// with a previously-used Idempotency-Key returns the original result.
async function issueCertificate(institutionId, { studentId, templateId, certificateTypeId, idempotencyKey }, actorUserId, req) {
  if (!studentId || !templateId) {
    throw new AppError('VALIDATION_ERROR', 'studentId and templateId are required.', 400);
  }

  if (idempotencyKey) {
    const existingJob = await prisma.background_jobs.findFirst({
      where: { institution_id: institutionId, job_type: 'CERTIFICATE_ISSUANCE', idempotency_key: idempotencyKey },
    });
    if (existingJob) {
      // SRS §87.11: a repeated key returns the original result, but only for the same
      // logical operation — a key reused with different inputs is a client bug, not a
      // legitimate replay, and must be rejected rather than silently returning the
      // original (wrong) certificate for the new request.
      const original = existingJob.payload || {};
      const sameRequest =
        original.studentId === studentId &&
        original.templateId === templateId &&
        (original.certificateTypeId ?? null) === (certificateTypeId ?? null);
      if (!sameRequest) {
        throw new AppError(
          'IDEMPOTENCY_CONFLICT',
          'This Idempotency-Key was already used for a different request.',
          409,
        );
      }
      const certificateId = existingJob.payload?.certificateId;
      const certificate = certificateId
        ? await prisma.certificates.findUnique({ where: { id: certificateId } })
        : null;
      return { certificate, job: existingJob, idempotent: true };
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const { certificate, version } = await createCertificateVersionRecord(tx, {
      institutionId,
      studentId,
      templateId,
      certificateTypeId,
    });

    const job = await tx.background_jobs.create({
      data: {
        job_type: 'CERTIFICATE_ISSUANCE',
        idempotency_key: idempotencyKey || null,
        status: 'QUEUED',
        institution_id: institutionId,
        created_by: actorUserId,
        payload: {
          certificateId: certificate.id,
          certificateVersionId: version.id,
          studentId,
          templateId,
          certificateTypeId: certificateTypeId ?? null,
        },
      },
    });

    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'CERTIFICATE_ISSUANCE_QUEUED',
        entityType: 'certificates',
        entityId: certificate.id,
        newValue: { certificateId: certificate.certificate_id },
        req,
      },
      tx,
    );

    return { certificate, job };
  });

  return { ...result, idempotent: false };
}

// Additive (not in SRS §87's frozen list) — an institution admin had no way to view or
// download the certificate they just issued anywhere in the app (the issue flow's
// "Confirm and issue" only ever showed a job status line, never the artifact itself).
// Mirrors StudentPortalService.getViewImage exactly (same watermarked-WebP-via-15-minute-
// presigned-R2-URL pattern used everywhere else in this app — the canonical PDF on
// Filebase/IPFS is never handed to any client, only used server-side for hash
// verification, per §6.4A), scoped to the institution's own certificate instead of a
// student's own.
async function getIssuedCertificateView(institutionId, certificateDbId) {
  const certificate = await prisma.certificates.findFirst({ where: { id: certificateDbId, institution_id: institutionId } });
  if (!certificate) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate not found.', 404);
  }
  const version = certificate.current_version_id
    ? await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } })
    : null;
  if (!version || version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version?.status ?? 'unknown'}).`, 400);
  }
  const webpArtifact = await prisma.certificate_artifacts.findFirst({
    where: { certificate_version_id: version.id, artifact_type: 'WEBP' },
  });
  if (!webpArtifact) {
    throw new AppError('STORAGE_UNAVAILABLE', 'Certificate image is not currently available.', 502);
  }
  const storageObject = await prisma.storage_objects.findUnique({ where: { id: webpArtifact.storage_object_id } });
  const url = await r2.presignedGetUrl(storageObject.bucket, storageObject.object_key, 900);
  return { url, expiresInSeconds: 900 };
}

// Additive (not in SRS §87's frozen list) — the institution admin who actually issued a
// certificate needs the real, unwatermarked, print-ready PDF, not the watermarked WebP
// used everywhere else for arm's-length viewing (public verification page, student
// portal). Explicit product decision: unlike those flows, the issuing institution's own
// admin, for their own institution's own certificate, gets the canonical Filebase/IPFS PDF
// directly — same server-side fetch VerificationService already uses for hash
// verification, just returned to the caller here instead of only compared against.
async function downloadIssuedCertificatePdf(institutionId, certificateDbId) {
  const certificate = await prisma.certificates.findFirst({ where: { id: certificateDbId, institution_id: institutionId } });
  if (!certificate) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate not found.', 404);
  }
  const version = certificate.current_version_id
    ? await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } })
    : null;
  if (!version || version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version?.status ?? 'unknown'}).`, 400);
  }
  const pdfArtifact = await prisma.certificate_artifacts.findFirst({
    where: { certificate_version_id: version.id, artifact_type: 'PDF' },
  });
  if (!pdfArtifact) {
    throw new AppError('STORAGE_UNAVAILABLE', 'Certificate PDF is not currently available.', 502);
  }
  const storageObject = await prisma.storage_objects.findUnique({ where: { id: pdfArtifact.storage_object_id } });
  const buffer = await filebase.downloadCertificatePdf(storageObject.bucket, certificate.certificate_id);
  return { buffer, certificateId: certificate.certificate_id };
}

// Additive (not in SRS §87's frozen list) — there was no way to browse an institution's
// issued certificates at all; revoking one meant typing its 10-char ID from memory into a
// bare text field. `q` matches the certificate ID or the holder's name; `studentId` scopes
// to one student's certificates (also what a future "certificates" section on a student's
// own detail page would use). Capped at 200 rows — a real paginated list is future work,
// not something to fake here.
async function listCertificates(institutionId, { studentId, q } = {}) {
  const trimmedQ = (q || '').trim();
  const certificates = await prisma.certificates.findMany({
    where: {
      institution_id: institutionId,
      ...(studentId ? { student_id: studentId } : {}),
      ...(trimmedQ
        ? {
            OR: [
              { certificate_id: { contains: trimmedQ, mode: 'insensitive' } },
              { students: { first_name: { contains: trimmedQ, mode: 'insensitive' } } },
              { students: { last_name: { contains: trimmedQ, mode: 'insensitive' } } },
              { students: { student_identifier: { contains: trimmedQ, mode: 'insensitive' } } },
            ],
          }
        : {}),
    },
    orderBy: { created_at: 'desc' },
    take: 200,
    include: { students: true },
  });
  if (certificates.length === 0) return [];

  const versionIds = certificates.map((c) => c.current_version_id).filter(Boolean);
  const versions =
    versionIds.length > 0 ? await prisma.certificate_versions.findMany({ where: { id: { in: versionIds } } }) : [];
  const versionById = new Map(versions.map((v) => [v.id, v]));

  return certificates.map((c) => {
    const version = c.current_version_id ? versionById.get(c.current_version_id) : null;
    return {
      id: c.id,
      certificateId: c.certificate_id,
      studentId: c.student_id,
      studentName: [c.students.first_name, c.students.last_name].filter(Boolean).join(' '),
      studentIdentifier: c.students.student_identifier,
      certificateType: c.certificate_type,
      status: version?.status ?? c.status,
      issuedAt: version?.issued_at ?? null,
      createdAt: c.created_at,
    };
  });
}

module.exports = {
  issueCertificate,
  generateUniqueCertificateId,
  createCertificateVersionRecord,
  getIssuedCertificateView,
  downloadIssuedCertificatePdf,
  listCertificates,
};
