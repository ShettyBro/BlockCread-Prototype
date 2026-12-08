/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const r2 = require('../lib/storage/r2');
const AppError = require('../utils/AppError');

// Student-facing certificate views, always scoped to req.auth.studentId
// (never a client-supplied student id).
async function listMyCertificates(studentId) {
  const certificates = await prisma.certificates.findMany({
    where: { student_id: studentId },
    orderBy: { created_at: 'desc' },
  });
  return Promise.all(
    certificates.map(async (c) => {
      const version = c.current_version_id
        ? await prisma.certificate_versions.findUnique({ where: { id: c.current_version_id } })
        : null;
      return {
        id: c.id,
        certificateId: c.certificate_id,
        certificateType: c.certificate_type,
        status: version?.status ?? c.status,
        issuedAt: version?.issued_at ?? null,
      };
    }),
  );
}

async function getMyCertificate(studentId, certificateDbId) {
  const certificate = await prisma.certificates.findFirst({ where: { id: certificateDbId, student_id: studentId } });
  if (!certificate) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate not found.', 404);
  }
  const version = certificate.current_version_id
    ? await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } })
    : null;
  const snapshot = version ? await prisma.certificate_snapshots.findUnique({ where: { certificate_version_id: version.id } }) : null;
  return {
    id: certificate.id,
    certificateId: certificate.certificate_id,
    certificateType: certificate.certificate_type,
    status: version?.status ?? certificate.status,
    issuedAt: version?.issued_at ?? null,
    qualification: snapshot?.qualification ?? null,
    course: snapshot?.course ?? null,
  };
}

// Serves a watermarked WebP of a valid certificate through a private 15-minute R2 URL.
// Revoked certificates remain visible historically, but their WebP viewer is disabled
// (same pattern already used identically in VerificationService).
async function getViewImage(studentId, certificateDbId) {
  const certificate = await prisma.certificates.findFirst({ where: { id: certificateDbId, student_id: studentId } });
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

// Additive: read-only "My Profile" tab. Corrections go through the institution (this
// student portal has no write path to academic_records), so this only ever reads.
async function getMyProfile(studentId) {
  const student = await prisma.students.findUnique({ where: { id: studentId } });
  if (!student) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Student not found.', 404);
  }
  const institution = await prisma.institutions.findUnique({ where: { id: student.institution_id } });
  const record = await prisma.academic_records.findUnique({ where: { student_id: studentId } });

  let qualification = null;
  let course = null;
  let specialization = null;
  if (record) {
    [qualification, course, specialization] = await Promise.all([
      prisma.qualification_catalog.findUnique({ where: { id: record.qualification_id } }),
      prisma.course_catalog.findUnique({ where: { id: record.course_id } }),
      record.specialization_id
        ? prisma.specialization_catalog.findUnique({ where: { id: record.specialization_id } })
        : Promise.resolve(null),
    ]);
  }

  return {
    fullName: [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' '),
    studentIdentifier: student.student_identifier,
    email: student.email,
    phone: student.phone,
    institutionName: institution.name,
    domain: qualification?.name ?? null,
    course: course?.name ?? null,
    specialization: specialization?.name ?? null,
    currentSemester: record?.current_semester ?? null,
    totalSemesters: record?.total_semesters ?? null,
    cgpa: record?.cgpa !== null && record?.cgpa !== undefined ? Number(record.cgpa) : null,
    backlogs: record?.backlogs ?? null,
    graduationYear: record?.graduation_year ?? null,
  };
}

module.exports = { listMyCertificates, getMyCertificate, getViewImage, getMyProfile };
