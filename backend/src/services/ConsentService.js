/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const VerificationService = require('./VerificationService');
const VCService = require('./VCService');
const ZKPService = require('./ZKPService');
const GCService = require('./GCService');
const r2 = require('../lib/storage/r2');
const AppError = require('../utils/AppError');

const MAX_SKILLS_LENGTH = 3000;

// A claim the student chooses to "prove only" (keep the exact value private, but let the
// recruiter confirm the job's own requirement is met) maps onto one of the 4 threshold/
// match ZKP circuits, the same ones the recruiter's own manual "Request a proof" form
// already uses (JobDetailPage.tsx), just derived automatically from the job's posted
// requirement instead of typed in by the recruiter after the fact.
const PROVABLE_CLAIM_TO_REQUIREMENT_TYPE = {
  CGPA: 'MIN_CGPA',
  BACKLOGS: 'MAX_BACKLOGS',
  SEMESTER: 'SEMESTER',
  QUALIFICATION: 'QUALIFICATION',
};
const REQUIREMENT_TYPE_TO_CIRCUIT = {
  MIN_CGPA: 'cgpa_at_least',
  MAX_BACKLOGS: 'backlogs_at_most',
  SEMESTER: 'semester_at_least',
  QUALIFICATION: 'qualification_match',
};

// The recruiter-driven consent workflow. requested_proofs/approved_proofs
// (credential_requests columns) can be any subset of ["VC","VP","ZKP"].
const SUPPORTED_PROOF_TYPES = ['VC', 'VP', 'ZKP'];
const RETENTION_MS = 48 * 60 * 60 * 1000; // trg_validate_credential_request_retention: exactly 48h
const DELIVERED_INFO_RETENTION_MS = 72 * 60 * 60 * 1000; // exactly 72h

function getPayloadEncryptionKey() {
  // Reuses INSTITUTION_KEY_ENCRYPTION_KEY rather than adding a new one: the same
  // reasoning applies to the platform VP key.
  return crypto.createHash('sha256').update(process.env.INSTITUTION_KEY_ENCRYPTION_KEY).digest();
}

function encryptPayload(plaintextBuffer) {
  const key = getPayloadEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintextBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]); // 12-byte IV || 16-byte tag || ciphertext
}

function decryptPayload(blob) {
  const key = getPayloadEncryptionKey();
  const iv = blob.subarray(0, 12);
  const authTag = blob.subarray(12, 28);
  const ciphertext = blob.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function claimValue(fieldKey, snapshot, institution) {
  switch (fieldKey) {
    case 'STUDENT_NAME': return snapshot.student_name;
    case 'STUDENT_IDENTIFIER': return snapshot.student_identifier;
    case 'QUALIFICATION': return snapshot.qualification;
    case 'COURSE': return snapshot.course;
    case 'SPECIALIZATION': return snapshot.specialization;
    case 'SEMESTER': return snapshot.semester;
    case 'CGPA': return snapshot.cgpa !== null ? Number(snapshot.cgpa) : null;
    case 'BACKLOGS': return snapshot.backlogs;
    case 'GRADUATION_YEAR': return snapshot.graduation_year;
    case 'INSTITUTION_NAME': return institution.name;
    default: return undefined;
  }
}

// POST /api/v1/recruiter/credential-requests.
async function createCredentialRequest(recruiterUserId, { jobId, studentId, requestedClaims, requestedProofs, purpose }, req) {
  if (!studentId || !Array.isArray(requestedClaims) || requestedClaims.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'studentId and at least one requestedClaims entry are required.', 400);
  }
  const proofs = requestedProofs || [];
  if (!Array.isArray(proofs)) {
    throw new AppError('VALIDATION_ERROR', 'requestedProofs must be an array.', 400);
  }
  if (proofs.some((p) => !SUPPORTED_PROOF_TYPES.includes(p))) {
    throw new AppError('VALIDATION_ERROR', `requestedProofs may only contain: ${SUPPORTED_PROOF_TYPES.join(', ')}.`, 400);
  }

  // Active eligibility and new credential requests are allowed only while
  // status = PUBLISHED AND expires_at > NOW. A jobId is optional on this endpoint (a
  // recruiter can request credentials outside any job posting), so the check only
  // applies when one is actually given.
  if (jobId) {
    const job = await prisma.jobs.findUnique({ where: { id: jobId } });
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found.', 404);
    }
    if (job.status !== 'PUBLISHED' || !job.expires_at || job.expires_at <= new Date()) {
      throw new AppError('JOB_EXPIRED', 'This job is no longer published or has expired.', 400);
    }
  }

  const requestedAt = new Date();
  const expiresAt = new Date(requestedAt.getTime() + RETENTION_MS); // must bit-for-bit match the CHECK constraint

  const created = await prisma.credential_requests.create({
    data: {
      recruiter_user_id: recruiterUserId,
      job_id: jobId,
      student_id: studentId,
      requested_claims: requestedClaims,
      requested_proofs: proofs,
      purpose: purpose || null,
      status: 'PENDING_STUDENT',
      requested_at: requestedAt,
      expires_at: expiresAt,
    },
  });

  await recordAudit({
    actorType: 'RECRUITER_USER',
    actorId: recruiterUserId,
    action: 'CREDENTIAL_REQUEST_CREATED',
    entityType: 'credential_requests',
    entityId: created.id,
    newValue: { studentId, requestedClaims, requestedProofs: proofs },
    req,
  });

  return created;
}

async function listRecruiterCredentialRequests(recruiterUserId) {
  return prisma.credential_requests.findMany({
    where: { recruiter_user_id: recruiterUserId },
    orderBy: { requested_at: 'desc' },
  });
}

// Returns every request regardless of status (Pending/Approved/Rejected/Expired all show
// in the student's history: previously only PENDING_STUDENT rows were ever returned,
// which meant a student had no way to see what they'd already responded to), enriched
// with the requester's organization name and the related job's title so the frontend
// never has to display a bare recruiter_user_id/job_id UUID.
async function listStudentCredentialRequests(studentId) {
  const requests = await prisma.credential_requests.findMany({
    where: { student_id: studentId },
    orderBy: { requested_at: 'desc' },
  });
  if (requests.length === 0) return [];

  const recruiterUserIds = [...new Set(requests.map((r) => r.recruiter_user_id))];
  const jobIds = [...new Set(requests.map((r) => r.job_id).filter(Boolean))];
  const [recruiterUsers, jobs] = await Promise.all([
    prisma.recruiter_users.findMany({ where: { id: { in: recruiterUserIds } }, include: { recruiters: true } }),
    jobIds.length > 0 ? prisma.jobs.findMany({ where: { id: { in: jobIds } } }) : Promise.resolve([]),
  ]);
  const orgNameByRecruiterUserId = new Map(recruiterUsers.map((ru) => [ru.id, ru.recruiters.organization_name]));
  const jobById = new Map(jobs.map((j) => [j.id, j]));

  // Requests past their 48h response window read as EXPIRED to the student even if a
  // background sweep hasn't flipped the stored status row yet: the deadline itself is
  // always authoritative (matches approveCredentialRequest's own expiry check).
  const now = new Date();
  return requests.map((r) => ({
    id: r.id,
    status: r.status === 'PENDING_STUDENT' && r.expires_at <= now ? 'EXPIRED' : r.status,
    organizationName: orgNameByRecruiterUserId.get(r.recruiter_user_id) ?? 'Unknown organization',
    jobTitle: r.job_id ? (jobById.get(r.job_id)?.title ?? null) : null,
    purpose: r.purpose,
    requestedClaims: r.requested_claims,
    requestedProofs: r.requested_proofs,
    approvedClaims: r.approved_claims,
    approvedProofs: r.approved_proofs,
    requestedAt: r.requested_at,
    expiresAt: r.expires_at,
    respondedAt: r.responded_at,
  }));
}

async function getOwnedByStudent(studentId, requestId) {
  const request = await prisma.credential_requests.findFirst({ where: { id: requestId, student_id: studentId } });
  if (!request) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Credential request not found.', 404);
  }
  return request;
}

async function getOwnedByRecruiter(recruiterUserId, requestId) {
  const request = await prisma.credential_requests.findFirst({ where: { id: requestId, recruiter_user_id: recruiterUserId } });
  if (!request) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Credential request not found.', 404);
  }
  return request;
}

// For each "prove only" claim, finds the job's own posted requirement of the matching
// type and derives a real ZKP statement from it: the exact same statement shapes the
// recruiter's manual "Request a proof" form already builds (JobDetailPage.tsx), just
// read off the job instead of typed in after the fact. A claim with no matching
// requirement on this job (e.g. the recruiter asked to keep CGPA private on a job that
// never set a CGPA requirement) has nothing meaningful to prove, so it's skipped rather
// than inventing an arbitrary threshold.
async function generateProveOnlyProofs(certificateVersionId, jobId, claims, requesterContext) {
  const requirementTypes = claims.map((c) => PROVABLE_CLAIM_TO_REQUIREMENT_TYPE[c]);
  const requirements = await prisma.job_requirements.findMany({
    where: { job_id: jobId, requirement_type: { in: requirementTypes } },
  });
  const requirementByType = new Map(requirements.map((r) => [r.requirement_type, r]));

  const results = [];
  for (const claim of claims) {
    const requirementType = PROVABLE_CLAIM_TO_REQUIREMENT_TYPE[claim];
    const requirement = requirementByType.get(requirementType);
    if (!requirement) continue;
    const circuitIdentifier = REQUIREMENT_TYPE_TO_CIRCUIT[requirementType];

    let statement;
    if (circuitIdentifier === 'cgpa_at_least') {
      statement = { thresholdScaled: Math.round(Number(requirement.value?.value) * 10) };
    } else if (circuitIdentifier === 'backlogs_at_most') {
      statement = { maximumBacklogs: Number(requirement.value?.value) };
    } else if (circuitIdentifier === 'semester_at_least') {
      statement = { minimumSemester: Number(requirement.value?.value) };
    } else if (circuitIdentifier === 'qualification_match') {
      // "Match" proves the credential's committed domain equals a specific catalog ID:
      // that's the student's own actual domain, not one of the (possibly several) IDs the
      // job's requirement allows via IN semantics.
      const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
      const academicVersion = await prisma.academic_record_versions.findUnique({
        where: { id: version.source_academic_record_version_id },
      });
      if (!academicVersion?.qualification_id) continue;
      statement = { qualificationId: academicVersion.qualification_id };
    } else {
      continue;
    }

    try {
      const proof = await ZKPService.generateAndVerifyProof(certificateVersionId, circuitIdentifier, statement, requesterContext);
      results.push({ claim, circuitIdentifier, satisfied: true, ...proof });
    } catch (err) {
      // The statement genuinely not holding (e.g. a stale requirement vs. the student's
      // current record) is a real, honest result: recorded as such, not thrown, so one
      // failed proof doesn't block the rest of the approval.
      results.push({ claim, circuitIdentifier, satisfied: false, error: err.message || String(err) });
    }
  }
  return results;
}

// The student may reduce the approved claim/proof set below what was requested,
// never widen it. The delivered payload is encrypted before storage in private R2;
// PostgreSQL stores only the reference/hash/encryption-version/delivery metadata.
//
// proveOnlyClaims (additive): for a provable claim (CGPA, backlogs, semester, domain)
// the student can choose to keep the exact value out of approvedClaims entirely and
// instead have this same approval action generate a real ZKP proof against the job's
// own posted requirement: proving the requirement is met instead of sharing the number.
// Disjoint from approvedClaims by construction (a claim is either disclosed or proved,
// never both) and only meaningful for a claim actually in requested_claims.
async function approveCredentialRequest(studentId, requestId, { approvedClaims, approvedProofs, proveOnlyClaims, skillsText }, req) {
  const request = await getOwnedByStudent(studentId, requestId);
  if (request.status !== 'PENDING_STUDENT') {
    throw new AppError('VALIDATION_ERROR', `Credential request cannot be approved from its current status (${request.status}).`, 400);
  }
  if (request.expires_at <= new Date()) {
    throw new AppError('CREDENTIAL_REQUEST_EXPIRED', 'Credential request has expired.', 400);
  }

  const finalApprovedClaims = approvedClaims !== undefined ? approvedClaims : request.requested_claims;
  const finalApprovedProofs = approvedProofs !== undefined ? approvedProofs : request.requested_proofs;
  const finalProveOnlyClaims = Array.isArray(proveOnlyClaims) ? proveOnlyClaims : [];
  if (!Array.isArray(finalApprovedClaims) || !Array.isArray(finalApprovedProofs)) {
    throw new AppError('VALIDATION_ERROR', 'approvedClaims and approvedProofs must be arrays.', 400);
  }
  if (finalApprovedClaims.some((c) => !request.requested_claims.includes(c))) {
    throw new AppError('VALIDATION_ERROR', 'approvedClaims must be a subset of requested_claims.', 400);
  }
  if (finalApprovedProofs.some((p) => !request.requested_proofs.includes(p))) {
    throw new AppError('VALIDATION_ERROR', 'approvedProofs must be a subset of requested_proofs.', 400);
  }
  if (finalProveOnlyClaims.some((c) => !request.requested_claims.includes(c) || finalApprovedClaims.includes(c))) {
    throw new AppError('VALIDATION_ERROR', 'proveOnlyClaims must be requested and must not also be in approvedClaims.', 400);
  }
  if (finalProveOnlyClaims.some((c) => !PROVABLE_CLAIM_TO_REQUIREMENT_TYPE[c])) {
    throw new AppError(
      'VALIDATION_ERROR',
      `proveOnlyClaims may only contain: ${Object.keys(PROVABLE_CLAIM_TO_REQUIREMENT_TYPE).join(', ')}.`,
      400,
    );
  }
  if (finalApprovedClaims.includes('SKILLS') && (!skillsText || !skillsText.trim())) {
    throw new AppError('VALIDATION_ERROR', 'skillsText is required when approving the SKILLS claim.', 400);
  }
  if (skillsText && skillsText.length > MAX_SKILLS_LENGTH) {
    throw new AppError('VALIDATION_ERROR', `skillsText cannot exceed ${MAX_SKILLS_LENGTH} characters.`, 400);
  }

  const student = await prisma.students.findUnique({ where: { id: studentId } });
  const institution = await prisma.institutions.findUnique({ where: { id: student.institution_id } });

  // credential_version_id on the request (if set) pins the delivery to a specific
  // historical version; otherwise resolve the student's current VALID certificate.
  let certificateVersionId = request.credential_version_id;
  let snapshot;
  if (certificateVersionId) {
    snapshot = await prisma.certificate_snapshots.findUnique({ where: { certificate_version_id: certificateVersionId } });
  } else {
    const certificate = await prisma.certificates.findFirst({ where: { student_id: studentId } });
    if (certificate?.current_version_id) {
      const version = await prisma.certificate_versions.findUnique({ where: { id: certificate.current_version_id } });
      if (version?.status === 'VALID') {
        certificateVersionId = version.id;
        snapshot = await prisma.certificate_snapshots.findUnique({ where: { certificate_version_id: version.id } });
      }
    }
  }
  if (!snapshot) {
    throw new AppError('VALIDATION_ERROR', 'Student has no currently VALID certificate to share.', 400);
  }

  // trg_validate_consent_claim_sets checks every claim key here against
  // credential_field_definitions, which only catalogs real certificate/snapshot-backed
  // fields. SKILLS is deliberately not one of those (see the comment on disclosedValues
  // below), so it has to be dropped from the two arrays this specific trigger reads; the
  // full claim set (SKILLS included) still lives untouched on credential_requests, which
  // has no such "known field" check, and in the delivered payload below.
  const consentRecordClaims = (arr) => arr.filter((c) => c !== 'SKILLS');

  // consent_records has to exist, committed, with status GRANTED before
  // generateProveOnlyProofs runs: ZKPService's own zkp_requests insert is guarded by
  // trg_validate_zkp_authorization_context, which requires a matching GRANTED
  // consent_records row for the consent_record_id it's given. Creating this row only
  // after the ZKP step (as a later step in the one $transaction below) meant that row
  // never existed yet when the trigger ran, so every "prove only" claim silently came
  // back satisfied: false -- not because the predicate was false, but because the
  // referenced consent didn't exist yet. Created standalone, ahead of time, specifically
  // so ZKPService has something real to point at.
  const consentRecordId = crypto.randomUUID();
  const consent = await prisma.consent_records.create({
    data: {
      id: consentRecordId,
      credential_request_id: request.id,
      student_id: studentId,
      recruiter_user_id: request.recruiter_user_id,
      purpose: request.purpose || 'Recruiter credential request',
      requested_claims: consentRecordClaims(request.requested_claims),
      requested_proofs: request.requested_proofs,
      approved_claims: consentRecordClaims(finalApprovedClaims),
      approved_proofs: finalApprovedProofs,
      status: 'GRANTED',
      granted_at: new Date(),
    },
  });

  const disclosedValues = {};
  for (const claim of finalApprovedClaims) {
    // SKILLS has no academic-snapshot backing (it's not a certificate field at all):
    // it's whatever the student typed into this specific approval, not looked up.
    const value = claim === 'SKILLS' ? skillsText.trim() : claimValue(claim, snapshot, institution);
    if (value !== undefined && value !== null) disclosedValues[claim] = value;
  }

  const outputs = {};
  if (finalApprovedProofs.includes('VC')) {
    outputs.vc = await VCService.generateVC(certificateVersionId, finalApprovedClaims);
  }
  if (finalProveOnlyClaims.length > 0) {
    outputs.zkp = await generateProveOnlyProofs(certificateVersionId, request.job_id, finalProveOnlyClaims, {
      requesterType: 'STUDENT',
      requesterId: studentId,
      consentRecordId,
    });
  }
  const deliveredAt = new Date();
  const payload = { claims: disclosedValues, outputs, deliveredAt: deliveredAt.toISOString() };
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = encryptPayload(plaintext);
  const objectKey = `shared/${institution.id}/${request.id}.enc`;
  await r2.upload(process.env.R2_BUCKET, objectKey, encrypted, 'application/octet-stream');
  const storageObject = await prisma.storage_objects.create({
    data: {
      institution_id: institution.id,
      provider: 'CLOUDFLARE_R2',
      object_kind: 'SHARED_CREDENTIAL_PAYLOAD',
      bucket: process.env.R2_BUCKET,
      object_key: objectKey,
      content_type: 'application/octet-stream',
      size_bytes: encrypted.length,
      sha256: crypto.createHash('sha256').update(plaintext).digest('hex'),
      status: 'ACTIVE',
    },
  });
  // schedule R2 deletion exactly 72h from delivery.
  await GCService.scheduleSharedPayloadCleanup(storageObject.id, deliveredAt);

  const result = await prisma.$transaction(async (tx) => {
    const updatedRequest = await tx.credential_requests.update({
      where: { id: request.id },
      data: {
        status: 'INFORMATION_DELIVERED',
        approved_claims: finalApprovedClaims,
        approved_proofs: finalApprovedProofs,
        responded_at: new Date(),
        delivered_payload_storage_object_id: storageObject.id,
        delivered_payload_sha256: crypto.createHash('sha256').update(plaintext).digest('hex'),
        delivery_encryption_version: 'aes256gcm-v1',
        delivered_at: deliveredAt,
        received_info_delete_at: new Date(deliveredAt.getTime() + DELIVERED_INFO_RETENTION_MS),
      },
    });

    // consent_records was already created above (ahead of the ZKP step, see comment
    // there) -- nothing left to do with it here except reference its id.
    await tx.credential_disclosure_events.create({
      data: {
        consent_record_id: consent.id,
        credential_request_id: request.id,
        student_id: studentId,
        recruiter_user_id: request.recruiter_user_id,
        disclosure_type: 'RECRUITER_CREDENTIAL_REQUEST',
        claim_keys: finalApprovedClaims,
        payload_sha256: crypto.createHash('sha256').update(plaintext).digest('hex'),
        expires_at: new Date(deliveredAt.getTime() + DELIVERED_INFO_RETENTION_MS),
      },
    });

    await recordAudit(
      {
        actorType: 'STUDENT',
        actorId: studentId,
        action: 'CREDENTIAL_REQUEST_APPROVED',
        entityType: 'credential_requests',
        entityId: request.id,
        newValue: { approvedClaims: finalApprovedClaims, approvedProofs: finalApprovedProofs },
        req,
      },
      tx,
    );

    return { request: updatedRequest, consent };
  });

  // Additive: the student had no way to learn whether their own "prove only" claim(s)
  // actually succeeded; that result previously lived only inside the encrypted payload
  // the recruiter later decrypts via getReceivedInformation. Only claim + satisfied are
  // surfaced here: never the raw proof/public-signals object or the raw error string,
  // which could otherwise leak internal ZKP-service error text to the student.
  if (outputs.zkp) {
    result.zkpResults = outputs.zkp.map((z) => ({ claim: z.claim, satisfied: z.satisfied }));
  }

  return result;
}

async function rejectCredentialRequest(studentId, requestId, { reason }, req) {
  const request = await getOwnedByStudent(studentId, requestId);
  if (request.status !== 'PENDING_STUDENT') {
    throw new AppError('VALIDATION_ERROR', `Credential request cannot be rejected from its current status (${request.status}).`, 400);
  }

  const updated = await prisma.credential_requests.update({
    where: { id: request.id },
    data: { status: 'REJECTED', responded_at: new Date(), rejection_reason: reason || null },
  });

  await recordAudit({
    actorType: 'STUDENT',
    actorId: studentId,
    action: 'CREDENTIAL_REQUEST_REJECTED',
    entityType: 'credential_requests',
    entityId: request.id,
    newValue: { reason: reason || null },
    req,
  });

  return updated;
}

// GET /api/v1/recruiter/credential-requests/:id/received.
async function getReceivedInformation(recruiterUserId, requestId) {
  const request = await getOwnedByRecruiter(recruiterUserId, requestId);
  if (!request.delivered_payload_storage_object_id) {
    throw new AppError('VALIDATION_ERROR', 'No information has been delivered for this request yet.', 400);
  }
  if (request.received_info_delete_at && request.received_info_delete_at <= new Date()) {
    throw new AppError('INFORMATION_EXPIRED', 'This delivered information has expired and been removed.', 404);
  }

  const storageObject = await prisma.storage_objects.findUnique({ where: { id: request.delivered_payload_storage_object_id } });
  const url = await r2.presignedGetUrl(process.env.R2_BUCKET, storageObject.object_key, 60);
  const res = await fetch(url);
  if (!res.ok) {
    throw new AppError('STORAGE_UNAVAILABLE', 'Unable to retrieve delivered information.', 502);
  }
  const encrypted = Buffer.from(await res.arrayBuffer());
  const plaintext = decryptPayload(encrypted);
  return JSON.parse(plaintext.toString('utf8'));
}

// POST /api/v1/recruiter/credential-requests/:id/verify: re-runs the same shared
// verification engine used everywhere else, and records a recruiter_verifications
// row (freshness window exactly 6h, DB CHECK-enforced).
async function verifyCredentialRequestCertificate(recruiterUserId, requestId, req) {
  const request = await getOwnedByRecruiter(recruiterUserId, requestId);

  let certificateVersionId = request.credential_version_id;
  let certificate;
  if (certificateVersionId) {
    const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
    certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id } });
  } else {
    // An unqualified findFirst could non-deterministically pick a DRAFT certificate
    // with no version at all (e.g. a template-preview leftover) over the student's real
    // issued one, leaving certificateVersionId null and crashing the
    // recruiter_verifications insert below (that relation isn't nullable). Only
    // considering certificates that actually have a version fixes both the crash and
    // the non-determinism.
    certificate = await prisma.certificates.findFirst({
      where: { student_id: request.student_id, current_version_id: { not: null } },
    });
    certificateVersionId = certificate?.current_version_id;
  }
  if (!certificate || !certificateVersionId) {
    throw new AppError('VALIDATION_ERROR', 'Student has no certificate to verify.', 400);
  }

  const outcome = await VerificationService.verifyCertificate(certificate.certificate_id, 'API', req);
  const verifiedAt = new Date();

  const verification = await prisma.recruiter_verifications.create({
    data: {
      credential_request_id: request.id,
      recruiter_user_id: recruiterUserId,
      certificate_version_id: certificateVersionId,
      status: outcome.status === 'VALID' ? 'VALID' : outcome.authentic ? 'INVALID' : 'FAILED',
      verified_at: verifiedAt,
      fresh_until: new Date(verifiedAt.getTime() + 6 * 60 * 60 * 1000),
      result_details: outcome,
    },
  });

  return verification;
}

// POST /api/v1/recruiter/credential-requests/:id/proof: queues a ZKP proof request;
// actual PLONK proof generation runs in the background, matching the identical
// treatment already specified for POST /api/v1/partner/zkp.
async function requestProof(recruiterUserId, requestId, { circuitIdentifier, statement }) {
  const request = await getOwnedByRecruiter(recruiterUserId, requestId);
  if (!request.approved_proofs.includes('ZKP')) {
    throw new AppError('ZKP_NOT_AUTHORIZED', 'The student did not approve a ZKP proof for this request.', 403);
  }
  if (!circuitIdentifier || !statement) {
    throw new AppError('VALIDATION_ERROR', 'circuitIdentifier and statement are required.', 400);
  }

  let certificateVersionId = request.credential_version_id;
  if (!certificateVersionId) {
    const certificate = await prisma.certificates.findFirst({ where: { student_id: request.student_id } });
    certificateVersionId = certificate?.current_version_id;
  }
  if (!certificateVersionId) {
    throw new AppError('VALIDATION_ERROR', 'Student has no certificate to generate a proof from.', 400);
  }

  const consent = await prisma.consent_records.findFirst({
    where: { credential_request_id: request.id, status: 'GRANTED' },
    orderBy: { granted_at: 'desc' },
  });
  if (!consent) {
    throw new AppError('CONSENT_REQUIRED', 'No granted consent record exists for this credential request.', 403);
  }

  return ZKPService.generateAndVerifyProof(certificateVersionId, circuitIdentifier, statement, {
    requesterType: 'RECRUITER',
    requesterId: recruiterUserId,
    consentRecordId: consent.id,
  });
}

module.exports = {
  createCredentialRequest,
  listRecruiterCredentialRequests,
  listStudentCredentialRequests,
  approveCredentialRequest,
  rejectCredentialRequest,
  getReceivedInformation,
  verifyCredentialRequestCertificate,
  requestProof,
};
