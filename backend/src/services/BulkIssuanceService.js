const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const CertificateService = require('./CertificateService');
const ArtifactService = require('./ArtifactService');
const SelfVerificationService = require('./SelfVerificationService');
const MerkleService = require('./MerkleService');
const PreviewService = require('./PreviewService');
const AppError = require('../utils/AppError');

// SRS §78.9: "filter/select students by academic attributes such as course, semester,
// passing year and other supported filters" — non-exhaustive. `studentIds` is an explicit
// manual-selection escape hatch (not itself named in the SRS text, but the roadmap's
// "selects one or more students" wording in §72.7 doesn't rule out direct selection, and
// every filter still enforces tenant isolation).
async function resolveSelectedStudents(institutionId, selectionFilters = {}) {
  if (Array.isArray(selectionFilters.studentIds) && selectionFilters.studentIds.length > 0) {
    return prisma.students.findMany({
      where: { id: { in: selectionFilters.studentIds }, institution_id: institutionId },
    });
  }

  const students = await prisma.students.findMany({ where: { institution_id: institutionId } });
  if (students.length === 0) {
    return [];
  }

  const academicRecords = await prisma.academic_records.findMany({
    where: { student_id: { in: students.map((s) => s.id) }, current_version_id: { not: null } },
  });
  if (academicRecords.length === 0) {
    return [];
  }

  // qualification_id/course_id/graduation_year/current_semester all live on the
  // versioned academic_record_versions row, not on academic_records itself.
  const versionWhere = { id: { in: academicRecords.map((r) => r.current_version_id) } };
  if (selectionFilters.qualificationId) versionWhere.qualification_id = selectionFilters.qualificationId;
  if (selectionFilters.courseId) versionWhere.course_id = selectionFilters.courseId;
  if (selectionFilters.graduationYear) versionWhere.graduation_year = selectionFilters.graduationYear;
  if (selectionFilters.semester) versionWhere.current_semester = selectionFilters.semester;

  const matchingVersions = await prisma.academic_record_versions.findMany({ where: versionWhere });
  const matchingRecordIds = new Set(matchingVersions.map((v) => v.academic_record_id));
  const matchingStudentIds = new Set(
    academicRecords.filter((r) => matchingRecordIds.has(r.id)).map((r) => r.student_id),
  );

  return students.filter((s) => matchingStudentIds.has(s.id));
}

// SRS §72.7: "previews one random selected student" — a lightweight count + single
// sample, no durable state created.
async function previewBulkIssuance(institutionId, { templateId, selectionFilters }) {
  if (!templateId) {
    throw new AppError('VALIDATION_ERROR', 'templateId is required.', 400);
  }
  const template = await prisma.certificate_templates.findFirst({
    where: { id: templateId, institution_id: institutionId, status: 'ACTIVE' },
  });
  if (!template) {
    throw new AppError('VALIDATION_ERROR', 'Template not found, not owned by this institution, or not ACTIVE.', 400);
  }

  const students = await resolveSelectedStudents(institutionId, selectionFilters || {});
  const sampleStudent = students.length > 0 ? students[Math.floor(Math.random() * students.length)] : null;

  // Filter mode's resolveSelectedStudents already only returns students with a real
  // academic record (it joins through academic_record_versions), but "Pick students"
  // mode (studentIds) can select anyone regardless of whether they have one yet — the
  // actual issuance pipeline (createCertificateVersionRecord) would fail those items
  // individually. Surfacing that here, per-student, is what makes the preview actually
  // show "who all students" matched and whether each one is really issuable, instead of
  // just a bare count.
  const academicRecords = students.length > 0
    ? await prisma.academic_records.findMany({ where: { student_id: { in: students.map((s) => s.id) } } })
    : [];
  const readyStudentIds = new Set(academicRecords.filter((r) => r.current_version_id).map((r) => r.student_id));

  const studentSummaries = students.map((s) => ({
    id: s.id,
    name: [s.first_name, s.middle_name, s.last_name].filter(Boolean).join(' '),
    studentIdentifier: s.student_identifier,
    ready: readyStudentIds.has(s.id),
  }));
  const validCount = studentSummaries.filter((s) => s.ready).length;

  // SRS §72.7 ("previews one random selected student") only required a name/ID sample,
  // but a bare name told the institution admin nothing about what will actually be
  // issued — reuses the exact same single-certificate preview renderer so this bulk
  // preview is pixel-accurate too, not a second, divergent rendering path.
  let sampleImageBase64;
  let sampleWarnings;
  if (sampleStudent && readyStudentIds.has(sampleStudent.id)) {
    try {
      const rendered = await PreviewService.previewCertificate(institutionId, {
        studentId: sampleStudent.id,
        templateId,
      });
      sampleImageBase64 = rendered.previewImageBase64;
      sampleWarnings = rendered.warnings;
    } catch {
      // A single sample render failing (e.g. transient storage issue) shouldn't block the
      // whole filter preview — the counts/list above are still useful without it.
      sampleImageBase64 = undefined;
    }
  }

  return {
    totalSelected: students.length,
    validCount,
    invalidCount: students.length - validCount,
    students: studentSummaries,
    sampleStudent: sampleStudent
      ? {
          id: sampleStudent.id,
          name: [sampleStudent.first_name, sampleStudent.middle_name, sampleStudent.last_name].filter(Boolean).join(' '),
          studentIdentifier: sampleStudent.student_identifier,
        }
      : null,
    sampleImageBase64,
    warnings: sampleWarnings,
  };
}

// SRS §20/§87.5 + roadmap M7: creates a durable BULK_CERTIFICATE_ISSUANCE background_jobs
// row + bulk_issuance_batches row and returns immediately; the internal async processor
// (jobProcessor.js) runs processBulkIssuance in the same container.
// Idempotency mirrors CertificateService.issueCertificate (SRS §87.11).
async function createBulkIssuance(institutionId, { templateId, selectionFilters, idempotencyKey }, actorUserId, req) {
  if (!templateId) {
    throw new AppError('VALIDATION_ERROR', 'templateId is required.', 400);
  }

  if (idempotencyKey) {
    const existingJob = await prisma.background_jobs.findFirst({
      where: { institution_id: institutionId, job_type: 'BULK_CERTIFICATE_ISSUANCE', idempotency_key: idempotencyKey },
    });
    if (existingJob) {
      // SRS §87.11: reject a key reused with different inputs rather than silently
      // returning the original (wrong) batch — same reasoning as CertificateService.
      const original = existingJob.payload || {};
      const sameRequest =
        original.templateId === templateId &&
        JSON.stringify(original.selectionFilters || {}) === JSON.stringify(selectionFilters || {});
      if (!sameRequest) {
        throw new AppError(
          'IDEMPOTENCY_CONFLICT',
          'This Idempotency-Key was already used for a different request.',
          409,
        );
      }
      const batchId = existingJob.payload?.bulkIssuanceBatchId;
      const batch = batchId ? await prisma.bulk_issuance_batches.findUnique({ where: { id: batchId } }) : null;
      return { batch, job: existingJob, idempotent: true };
    }
  }

  const template = await prisma.certificate_templates.findFirst({
    where: { id: templateId, institution_id: institutionId, status: 'ACTIVE' },
  });
  if (!template) {
    throw new AppError('VALIDATION_ERROR', 'Template not found, not owned by this institution, or not ACTIVE.', 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    const job = await tx.background_jobs.create({
      data: {
        job_type: 'BULK_CERTIFICATE_ISSUANCE',
        idempotency_key: idempotencyKey || null,
        status: 'QUEUED',
        institution_id: institutionId,
        created_by: actorUserId,
        payload: {},
      },
    });

    const batch = await tx.bulk_issuance_batches.create({
      data: {
        institution_id: institutionId,
        background_job_id: job.id,
        template_id: templateId,
        selection_filters: selectionFilters || {},
        status: 'QUEUED',
        created_by: actorUserId,
      },
    });

    await tx.background_jobs.update({
      where: { id: job.id },
      data: { payload: { bulkIssuanceBatchId: batch.id, templateId, selectionFilters: selectionFilters || {} } },
    });

    await recordAudit(
      {
        actorType: 'INSTITUTION_USER',
        actorId: actorUserId,
        institutionId,
        action: 'BULK_ISSUANCE_QUEUED',
        entityType: 'bulk_issuance_batches',
        entityId: batch.id,
        newValue: { templateId, selectionFilters: selectionFilters || {} },
        req,
      },
      tx,
    );

    return { batch, job };
  });

  return { ...result, idempotent: false };
}

async function runWithConcurrency(items, limit, worker) {
  let index = 0;
  async function runner() {
    while (index < items.length) {
      const current = index;
      index += 1;
      await worker(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runner));
}

function workerConcurrency() {
  return Number(process.env.WORKER_CONCURRENCY) || 2;
}

// Processes one item of the batch end to end through the same pipeline single-certificate
// issuance uses (SRS §72.7 "creates independent issuance items"; §72.9 "the institution
// can later retry the failed student through the normal single-certificate issuance
// workflow" implies the same underlying engine). Returns { versionId } on success or
// throws — the caller records the outcome per-item so one failure never cancels the batch
// (SRS §72.7/§72.10).
async function processOneItem(batch, student, sequenceNumber) {
  const { certificate, version } = await prisma.$transaction((tx) =>
    CertificateService.createCertificateVersionRecord(tx, {
      institutionId: batch.institution_id,
      studentId: student.id,
      templateId: batch.template_id,
      certificateTypeId: null,
    }),
  );

  await prisma.bulk_issuance_certificates.create({
    data: {
      institution_id: batch.institution_id,
      bulk_issuance_batch_id: batch.id,
      certificate_version_id: version.id,
      sequence_number: sequenceNumber,
      status: 'RUNNING',
      last_attempt_at: new Date(),
    },
  });

  try {
    await ArtifactService.processCertificateArtifacts(version.id);
    await prisma.certificate_versions.update({ where: { id: version.id }, data: { status: 'ISSUED' } });
    await SelfVerificationService.selfVerify(version.id);

    await prisma.bulk_issuance_certificates.update({
      where: { certificate_version_id: version.id },
      data: { status: 'COMPLETED' },
    });

    return { versionId: version.id, certificateId: certificate.certificate_id };
  } catch (err) {
    await prisma.bulk_issuance_certificates.update({
      where: { certificate_version_id: version.id },
      data: {
        status: 'FAILED',
        failed_at: new Date(),
        error_code: err.integrityFailure ? 'ISSUANCE_FAILED' : 'INTERNAL_ERROR',
        error_message: String(err.message || err).slice(0, 2000),
      },
    });
    // Distinguishes this from a failure in createCertificateVersionRecord (thrown before
    // any bulk_issuance_certificates row could exist) so the caller doesn't double-record
    // an already-recorded failure into the job's preVersionFailures list.
    err.certificateVersionRecorded = true;
    throw err;
  }
}

// SRS §20/§72.7-§72.13 + roadmap M7: invoked by jobProcessor for a BULK_CERTIFICATE_ISSUANCE
// job. Bounded internal concurrency only — never a separate worker/queue.
// One student's failure never cancels the batch; only successfully-issued certificates
// enter the Merkle batch (§72.12).
async function processBulkIssuance(bulkIssuanceBatchId) {
  const batch = await prisma.bulk_issuance_batches.findUnique({ where: { id: bulkIssuanceBatchId } });
  const students = await resolveSelectedStudents(batch.institution_id, batch.selection_filters || {});

  await prisma.bulk_issuance_batches.update({
    where: { id: batch.id },
    data: { status: 'RUNNING', selected_student_count: students.length },
  });

  const successVersionIds = [];
  let completedCount = 0;
  let failedCount = 0;
  const preVersionFailures = [];

  await runWithConcurrency(students, workerConcurrency(), async (student, i) => {
    try {
      const { versionId } = await processOneItem(batch, student, i + 1);
      successVersionIds.push(versionId);
      completedCount += 1;
    } catch (err) {
      failedCount += 1;
      // A failure inside CertificateService.createCertificateVersionRecord happens before
      // any certificate_version exists, so it cannot be recorded in
      // bulk_issuance_certificates (certificate_version_id is NOT NULL there) — recorded
      // in the job's result JSON and the audit log instead. A real schema gap.
      if (!err.certificateVersionRecorded) {
        preVersionFailures.push({ studentId: student.id, error: String(err.message || err).slice(0, 500) });
      }
    }

    await prisma.background_jobs.update({
      where: { id: batch.background_job_id },
      data: {
        progress_total: students.length,
        progress_completed: completedCount,
        progress_failed: failedCount,
        progress_percent: students.length > 0 ? Math.round(((completedCount + failedCount) / students.length) * 100) : 100,
      },
    });
  });

  let merkleBatch = null;
  if (successVersionIds.length > 0) {
    merkleBatch = await MerkleService.buildAndAnchorMerkleBatch(batch.institution_id, batch.id, successVersionIds);
  }

  const finalStatus = failedCount === 0 ? 'COMPLETED' : successVersionIds.length > 0 ? 'COMPLETED_WITH_FAILURES' : 'FAILED';

  await prisma.bulk_issuance_batches.update({
    where: { id: batch.id },
    data: {
      status: finalStatus,
      generated_certificate_count: successVersionIds.length,
      failed_certificate_count: failedCount,
      completed_at: new Date(),
    },
  });

  await prisma.background_jobs.update({
    where: { id: batch.background_job_id },
    data: {
      result: {
        generatedCount: successVersionIds.length,
        failedCount,
        merkleBatchId: merkleBatch?.id || null,
        preVersionFailures,
      },
    },
  });

  return { batchId: batch.id, status: finalStatus, generatedCount: successVersionIds.length, failedCount };
}

// SRS §72.9: "the institution can later retry the failed student through the normal
// single-certificate issuance workflow" — this re-runs only the FAILED items of an
// already-processed batch through the same per-item pipeline, in place, rather than
// routing them through CertificateService.issueCertificate (which would mint a second,
// unrelated background_jobs row and a brand-new certificate_id for what is really a retry
// of the same bulk item).
async function retryFailedBulkIssuance(institutionId, bulkIssuanceBatchId) {
  const batch = await prisma.bulk_issuance_batches.findFirst({
    where: { id: bulkIssuanceBatchId, institution_id: institutionId },
  });
  if (!batch) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Bulk issuance batch not found.', 404);
  }

  const failedItems = await prisma.bulk_issuance_certificates.findMany({
    where: { bulk_issuance_batch_id: batch.id, status: 'FAILED' },
  });

  let completedCount = 0;
  let stillFailedCount = 0;
  const retriedVersionIds = [];

  for (const item of failedItems) {
    try {
      await ArtifactService.processCertificateArtifacts(item.certificate_version_id);
      await prisma.certificate_versions.update({ where: { id: item.certificate_version_id }, data: { status: 'ISSUED' } });
      await SelfVerificationService.selfVerify(item.certificate_version_id);
      await prisma.bulk_issuance_certificates.update({
        where: { id: item.id },
        data: { status: 'COMPLETED', retry_count: { increment: 1 }, last_attempt_at: new Date() },
      });
      retriedVersionIds.push(item.certificate_version_id);
      completedCount += 1;
    } catch (err) {
      stillFailedCount += 1;
      await prisma.bulk_issuance_certificates.update({
        where: { id: item.id },
        data: {
          retry_count: { increment: 1 },
          last_attempt_at: new Date(),
          error_code: err.integrityFailure ? 'ISSUANCE_FAILED' : 'INTERNAL_ERROR',
          error_message: String(err.message || err).slice(0, 2000),
        },
      });
    }
  }

  const remainingFailed = await prisma.bulk_issuance_certificates.count({
    where: { bulk_issuance_batch_id: batch.id, status: 'FAILED' },
  });

  await prisma.bulk_issuance_batches.update({
    where: { id: batch.id },
    data: {
      status: remainingFailed === 0 ? 'COMPLETED' : 'COMPLETED_WITH_FAILURES',
      generated_certificate_count: { increment: completedCount },
      failed_certificate_count: remainingFailed,
    },
  });

  return { retriedCount: failedItems.length, completedCount, stillFailedCount, retriedVersionIds };
}

module.exports = {
  previewBulkIssuance,
  createBulkIssuance,
  processBulkIssuance,
  retryFailedBulkIssuance,
  resolveSelectedStudents,
};
