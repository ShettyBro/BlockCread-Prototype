/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const poseidon = require('../lib/zkp/poseidon');

// Generates Poseidon commitments for every ZKP-enabled claim (allowed_for_zkp=TRUE on
// credential_field_definitions: CGPA, QUALIFICATION, BACKLOGS, GRADUATION_YEAR,
// SEMESTER) at issuance time. Called from ArtifactService.processCertificateArtifacts,
// best-effort: never blocks a certificate from reaching VALID, since no trigger
// requires credential_claim_commitments rows to exist.
//
// Each DOMAIN_* constant is a fixed Poseidon domain separator, assigned once and never
// reused or reordered, since changing one would silently change every future commitment
// for that claim type without changing already-issued ones, breaking verification.
const DOMAIN_QUALIFICATION = 1n;
const DOMAIN_CGPA = 2n;
const DOMAIN_BACKLOGS = 3n;
const DOMAIN_GRADUATION_YEAR = 4n;
const DOMAIN_SEMESTER = 5n; // added for the semester_at_least circuit

function getEncryptionKey() {
  return crypto.createHash('sha256').update(process.env.INSTITUTION_KEY_ENCRYPTION_KEY).digest();
}

function encryptSalt(saltBigInt) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(saltBigInt.toString(), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]);
}

function decryptSalt(blob) {
  const key = getEncryptionKey();
  const iv = blob.subarray(0, 12);
  const authTag = blob.subarray(12, 28);
  const ciphertext = blob.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return BigInt(plaintext.toString('utf8'));
}

// Claim value encodings.
function encodeCgpa(cgpaDecimal) {
  return BigInt(Math.round(Number(cgpaDecimal) * 10));
}
function encodeQualificationId(qualificationUuid) {
  const hex = qualificationUuid.replace(/-/g, '');
  return poseidon.reduceMod(BigInt(`0x${hex}`));
}
function encodeBacklogs(backlogs) {
  return BigInt(backlogs);
}
function encodeGraduationYear(graduationYear) {
  return BigInt(graduationYear);
}
function encodeSemester(semester) {
  return BigInt(semester);
}

async function generateCommitment(certificateVersionId, certificateId, versionNumber, fieldKey, domainSeparator, claimValueField, tx = prisma) {
  const fieldDef = await tx.credential_field_definitions.findFirst({
    where: { field_key: fieldKey, status: 'ACTIVE', allowed_for_zkp: true },
  });
  if (!fieldDef) return null;

  const credentialBindingField = await poseidon.credentialBindingField(certificateId, versionNumber);
  const credentialBindingHash = poseidon.credentialBindingHashHex(certificateId, versionNumber);
  const salt = await poseidon.generateSalt();
  const claimCommitment = await poseidon.commitment(domainSeparator, claimValueField, credentialBindingField, salt);

  return tx.credential_claim_commitments.create({
    data: {
      certificate_version_id: certificateVersionId,
      field_definition_id: fieldDef.id,
      claim_commitment: claimCommitment,
      credential_binding_hash: credentialBindingHash,
      encrypted_salt: encryptSalt(salt),
      encoding_version: 'ZKP_BINDING_V1',
    },
  });
}

// Requires certificate_versions.source_academic_record_version_id (the authoritative
// qualification_id/cgpa/backlogs/graduation_year source; certificate_snapshots only
// stores the human-readable qualification label, not its catalog UUID). Synthetic
// certificates created without a real academic record (still the only way to exercise
// most of this backend end-to-end, pending a real catalog dataset) have nothing to
// generate commitments from. This returns cleanly with an empty result rather than
// throwing, since ZKP proofs are an optional capability layered on top of an
// already-valid certificate, never a prerequisite for one.
async function generateCommitmentsForVersion(certificateVersionId, tx = prisma) {
  const version = await tx.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  if (!version.source_academic_record_version_id) {
    return { generated: 0, reason: 'no source academic record version' };
  }
  const certificate = await tx.certificates.findUnique({ where: { id: version.certificate_id } });
  const academicRecordVersion = await tx.academic_record_versions.findUnique({
    where: { id: version.source_academic_record_version_id },
  });

  const results = await Promise.all([
    generateCommitment(
      certificateVersionId,
      certificate.certificate_id,
      version.version_number,
      'QUALIFICATION',
      DOMAIN_QUALIFICATION,
      await encodeQualificationId(academicRecordVersion.qualification_id),
      tx,
    ),
    academicRecordVersion.cgpa !== null
      ? generateCommitment(
          certificateVersionId,
          certificate.certificate_id,
          version.version_number,
          'CGPA',
          DOMAIN_CGPA,
          encodeCgpa(academicRecordVersion.cgpa),
          tx,
        )
      : null,
    generateCommitment(
      certificateVersionId,
      certificate.certificate_id,
      version.version_number,
      'BACKLOGS',
      DOMAIN_BACKLOGS,
      encodeBacklogs(academicRecordVersion.backlogs),
      tx,
    ),
    generateCommitment(
      certificateVersionId,
      certificate.certificate_id,
      version.version_number,
      'GRADUATION_YEAR',
      DOMAIN_GRADUATION_YEAR,
      encodeGraduationYear(academicRecordVersion.graduation_year),
      tx,
    ),
    // current_semester is nullable (a completed/graduated record may have none): same
    // null-guard pattern as CGPA above.
    academicRecordVersion.current_semester !== null
      ? generateCommitment(
          certificateVersionId,
          certificate.certificate_id,
          version.version_number,
          'SEMESTER',
          DOMAIN_SEMESTER,
          encodeSemester(academicRecordVersion.current_semester),
          tx,
        )
      : null,
  ]);

  return { generated: results.filter(Boolean).length };
}

module.exports = {
  generateCommitmentsForVersion,
  decryptSalt,
  encodeCgpa,
  encodeQualificationId,
  encodeBacklogs,
  encodeGraduationYear,
  encodeSemester,
  DOMAIN_QUALIFICATION,
  DOMAIN_CGPA,
  DOMAIN_BACKLOGS,
  DOMAIN_GRADUATION_YEAR,
  DOMAIN_SEMESTER,
};
