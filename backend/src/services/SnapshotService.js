/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');

// Builds the immutable snapshot from the student's current academic record state at
// issuance time. Later academic changes never retroactively alter an issued
// certificate: only a revoke+reissue (see ImpactAnalysisService) can.
async function buildSnapshot(certificateVersionId, student, institution, academicRecord, academicRecordVersion, tx = prisma) {
  const [qualification, course, specialization] = await Promise.all([
    tx.qualification_catalog.findUnique({ where: { id: academicRecordVersion.qualification_id } }),
    tx.course_catalog.findUnique({ where: { id: academicRecordVersion.course_id } }),
    academicRecordVersion.specialization_id
      ? tx.specialization_catalog.findUnique({ where: { id: academicRecordVersion.specialization_id } })
      : Promise.resolve(null),
  ]);

  const snapshot = await tx.certificate_snapshots.create({
    data: {
      certificate_version_id: certificateVersionId,
      academic_record_version_id: academicRecordVersion.id,
      student_name: [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' '),
      student_identifier: student.student_identifier,
      qualification: qualification?.name || null,
      course: course?.name || null,
      specialization: specialization?.name || null,
      semester: academicRecordVersion.current_semester,
      cgpa: academicRecordVersion.cgpa,
      backlogs: academicRecordVersion.backlogs,
      graduation_year: academicRecordVersion.graduation_year,
      institution_name: institution.name,
      certificate_data: {},
      canonicalization_version: 'v1',
    },
  });

  const claimBindings = [
    ['STUDENT_NAME', snapshot.student_name !== null],
    ['STUDENT_IDENTIFIER', true],
    ['QUALIFICATION', !!snapshot.qualification],
    ['COURSE', !!snapshot.course],
    ['SPECIALIZATION', !!snapshot.specialization],
    ['SEMESTER', snapshot.semester !== null],
    ['CGPA', snapshot.cgpa !== null],
    ['BACKLOGS', snapshot.backlogs !== null],
    ['GRADUATION_YEAR', snapshot.graduation_year !== null],
    ['INSTITUTION_NAME', true],
  ];
  for (const [claimKey, present] of claimBindings) {
    if (!present) continue;
    await tx.certificate_claim_bindings.create({
      data: {
        certificate_version_id: certificateVersionId,
        claim_key: claimKey,
        source_type: 'ACADEMIC_RECORD_VERSION',
        source_reference: academicRecordVersion.id,
      },
    });
  }

  return snapshot;
}

module.exports = { buildSnapshot };
