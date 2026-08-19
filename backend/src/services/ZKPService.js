const crypto = require('crypto');
const prisma = require('../lib/prisma');
const poseidon = require('../lib/zkp/poseidon');
const prover = require('../lib/zkp/prover');
const verifier = require('../lib/zkp/verifier');
const CommitmentService = require('./CommitmentService');
const { canonicalBytes } = require('../lib/crypto/jcs');
const r2 = require('../lib/storage/r2');
const AppError = require('../utils/AppError');

// SRS §85 (FROZEN) + roadmap M9. ZKP generation is synchronous within the request (like
// VC/VP, §76.2/§76.3's "on-demand" framing) rather than dispatched as a separate
// ZKP_GENERATION background job: real PLONK proving for these circuits measured 30-90s
// live in this environment, and the SRS's exact M8/M9 route list has no polling endpoint
// for an async ZKP job's result, so a queue-then-poll design would require inventing an
// endpoint beyond §87. `zkp_requests`/`zkp_proofs` rows are still written (REQUESTED ->
// GENERATING -> READY/FAILED) for the same audit-trail reasons as every other SRS-
// specified workflow table, even though nothing external polls them mid-flight. This is
// a real prototype-scale tradeoff (long HTTP round-trips, no reverse-proxy timeout
// headroom checked).

async function findCommitment(certificateVersionId, fieldKey) {
  const fieldDef = await prisma.credential_field_definitions.findFirst({ where: { field_key: fieldKey } });
  if (!fieldDef) return null;
  return prisma.credential_claim_commitments.findUnique({
    where: { certificate_version_id_field_definition_id: { certificate_version_id: certificateVersionId, field_definition_id: fieldDef.id } },
  });
}

// circuitIdentifier: 'cgpa_at_least' | 'qualification_match' | 'academic_eligibility'
// statement: circuit-specific public threshold(s), e.g. { thresholdScaled: 80 } for
// cgpa_at_least, { qualificationId: '<uuid>' } for qualification_match.
// requesterContext: { requesterType: 'STUDENT'|'RECRUITER'|'API_CLIENT', requesterId,
// consentRecordId } — validate_zkp_requester()/validate_zkp_target_context() (DB
// triggers) require both requester_id (matching an ACTIVE row of the stated type) and a
// GRANTED consent_record_id for RECRUITER/API_CLIENT requesters. An earlier version of
// this function hardcoded requester_type='API_CLIENT' with no requester_id at all,
// which is fully blocking for every caller (including the recruiter proof-request path,
// which is not an API client) — found live during end-to-end testing.
async function generateAndVerifyProof(certificateVersionId, circuitIdentifier, statement, requesterContext) {
  if (!requesterContext?.requesterType || !requesterContext?.requesterId || !requesterContext?.consentRecordId) {
    throw new AppError('VALIDATION_ERROR', 'A valid requester context (with granted consent) is required to generate a ZKP proof.', 400);
  }

  const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  if (!version) {
    throw new AppError('RESOURCE_NOT_FOUND', 'Certificate version not found.', 404);
  }
  // SRS §76.7: always check current status first — REVOKED must never yield a proof. This
  // check runs BEFORE the cache-read below too (a locked project rule: never skip the
  // current-status check when returning a cached result) — a certificate revoked after a
  // proof was cached must not have that cache entry served just because it still exists.
  if (version.status !== 'VALID') {
    throw new AppError('VALIDATION_ERROR', `Certificate is not currently VALID (status: ${version.status}).`, 400);
  }

  const circuit = await prisma.zkp_circuits.findFirst({ where: { circuit_identifier: circuitIdentifier, status: 'ACTIVE' } });
  if (!circuit) {
    throw new AppError('VALIDATION_ERROR', `Unknown or inactive ZKP circuit: ${circuitIdentifier}.`, 400);
  }

  const certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id }, select: { institution_id: true } });

  // SRS §85.6: "operational proof caching" with a 15-minute default lifetime and an exact
  // cache-key format. Found live during a full line-by-line SRS audit that the R2 upload
  // at the bottom of this function was write-only — nothing ever read it back, so
  // every request regenerated a full 30-90s PLONK proof even for an identical repeat within
  // the cache window. `permission_id` in the SRS's key format refers to `credential_permissions`
  // (schema table), but that table is never populated anywhere in this codebase — the
  // API-partner consent-grant mechanism that would create rows there doesn't exist yet.
  // `requesterContext.consentRecordId` is the actual
  // authorization-scoping value driving every real ZKP request today, so it's used as the
  // practical stand-in: it preserves the key format's real purpose (two different grants
  // for the same statement never collide on one cache entry) without inventing a use of a
  // table nothing else reads or writes.
  const statementHash = crypto.createHash('sha256').update(canonicalBytes(statement)).digest('hex');
  const cacheKey = `zkp:v1:${certificateVersionId}:${circuitIdentifier}:${circuit.version}:${statementHash}:${requesterContext.consentRecordId}`;

  const cachedObject = await prisma.storage_objects.findFirst({
    where: {
      provider: 'CLOUDFLARE_R2',
      object_kind: 'ZKP_CACHE',
      bucket: process.env.R2_BUCKET,
      object_key: cacheKey,
      status: 'ACTIVE',
      created_at: { gt: new Date(Date.now() - 15 * 60 * 1000) },
    },
  });
  if (cachedObject) {
    try {
      const url = await r2.presignedGetUrl(process.env.R2_BUCKET, cacheKey, 60);
      const res = await fetch(url);
      if (res.ok) {
        const cached = await res.json();
        // Cheap re-verify even on a cache hit (milliseconds, vs. 30-90s to regenerate) —
        // a cached proof is never trusted just because the object exists, same "always
        // verify before returning" principle as a freshly generated one (§85.5/§97.2).
        const stillValid = await verifier.verifyProof(circuitIdentifier, cached.publicSignals, cached.proof);
        if (stillValid) return { ...cached, cached: true };
      }
    } catch {
      // Any cache-read/parse/verify failure falls through to a fresh generation below —
      // a broken cache must never block a legitimate request.
    }
  }

  const input = await buildCircuitInput(circuitIdentifier, certificateVersionId, statement);

  const zkpRequest = await prisma.zkp_requests.create({
    data: {
      requester_type: requesterContext.requesterType,
      requester_id: requesterContext.requesterId,
      student_id: input.studentId,
      consent_record_id: requesterContext.consentRecordId,
      certificate_version_id: certificateVersionId,
      circuit_id: circuit.id,
      requested_claims: input.claimFieldKeys,
      requested_statement: statement,
      status: 'GENERATING',
    },
  });

  let proof;
  let publicSignals;
  try {
    ({ proof, publicSignals } = await prover.generateProof(circuitIdentifier, input.circuitInput));
  } catch (err) {
    await prisma.zkp_requests.update({ where: { id: zkpRequest.id }, data: { status: 'FAILED' } });
    if (err.code === 'ZKP_UNAVAILABLE') throw new AppError('STORAGE_UNAVAILABLE', 'ZKP circuit artifacts are unavailable.', 503);
    // A witness-generation failure most often means the underlying predicate is false
    // (e.g. CGPA genuinely below threshold) — never surfaced as a crash, but also never
    // silently treated as success.
    throw new AppError('ZKP_INVALID', 'Unable to generate a proof for the requested statement.', 400);
  }

  // SRS §85.5/§97.2: always verify before returning/caching — a proof is never trusted
  // merely because generation succeeded.
  const isValid = await verifier.verifyProof(circuitIdentifier, publicSignals, proof);
  if (!isValid) {
    await prisma.zkp_requests.update({ where: { id: zkpRequest.id }, data: { status: 'FAILED' } });
    throw new AppError('INTERNAL_ERROR', 'Generated proof failed self-verification.', 500);
  }

  const zkpProof = await prisma.zkp_proofs.create({
    data: {
      request_id: zkpRequest.id,
      proof_reference: JSON.stringify(proof),
      proof_format: 'SNARKJS_PLONK_JSON_V1',
      public_inputs: publicSignals,
      proof_hash: crypto.createHash('sha256').update(canonicalBytes(proof)).digest('hex'),
      status: 'VERIFIED',
      expires_at: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  await prisma.zkp_requests.update({ where: { id: zkpRequest.id }, data: { status: 'VERIFIED' } });

  const result = { proof, publicSignals, circuitIdentifier, protocol: 'plonk', curve: 'bn128' };

  // SRS §85.6: R2 cache, 15-min TTL (enforced by the `created_at` freshness window on the
  // read path above, not by any R2-side expiration). Also writes a `storage_objects`
  // tracking row — same upsert pattern VCService.getOrGenerateVC already uses for its own
  // cache — since that's what the read path above actually queries to know a fresh entry
  // exists; the raw R2 upload alone (the only thing this used to do) is invisible to it.
  const buffer = Buffer.from(JSON.stringify(result), 'utf8');
  await r2.upload(process.env.R2_BUCKET, cacheKey, buffer, 'application/json')
    .then(() => {
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      return prisma.storage_objects.upsert({
        where: { provider_bucket_object_key: { provider: 'CLOUDFLARE_R2', bucket: process.env.R2_BUCKET, object_key: cacheKey } },
        create: {
          institution_id: certificate.institution_id,
          provider: 'CLOUDFLARE_R2',
          object_kind: 'ZKP_CACHE',
          bucket: process.env.R2_BUCKET,
          object_key: cacheKey,
          content_type: 'application/json',
          size_bytes: buffer.length,
          sha256,
          status: 'ACTIVE',
        },
        update: { size_bytes: buffer.length, sha256, status: 'ACTIVE', created_at: new Date(), deleted_at: null },
      });
    })
    .catch(() => {
      // Caching is an optimization, never a correctness requirement — the proof itself
      // was already generated and verified above regardless of whether this succeeds.
    });

  return { ...result, zkpProofId: zkpProof.id };
}

// Decrypts stored salts and builds the exact witness shape each circuit expects.
// CRITICAL: the actual private claim value (e.g. the real CGPA) is never accepted from
// the HTTP caller (that would defeat the entire purpose of a zero-knowledge proof — the
// verifier/recruiter/API-partner must never see it). It is re-derived server-side from
// the *same* authoritative source CommitmentService used when the commitment was
// originally created (certificate_versions.source_academic_record_version_id ->
// academic_record_versions), so the caller-supplied `statement` contains only the
// public threshold/expected value being proven against, never the secret itself.
async function buildCircuitInput(circuitIdentifier, certificateVersionId, statement) {
  const version = await prisma.certificate_versions.findUnique({ where: { id: certificateVersionId } });
  const certificate = await prisma.certificates.findUnique({ where: { id: version.certificate_id } });
  const credentialBindingField = await poseidon.credentialBindingField(certificate.certificate_id, version.version_number);

  if (!version.source_academic_record_version_id) {
    throw new AppError('VALIDATION_ERROR', 'This certificate has no source academic record to prove claims from.', 400);
  }
  const academicRecordVersion = await prisma.academic_record_versions.findUnique({
    where: { id: version.source_academic_record_version_id },
  });

  async function claim(fieldKey) {
    const row = await findCommitment(certificateVersionId, fieldKey);
    if (!row) {
      throw new AppError('VALIDATION_ERROR', `No ZKP commitment exists for claim ${fieldKey} on this certificate.`, 400);
    }
    return { commitment: BigInt(`0x${row.claim_commitment}`).toString(), salt: CommitmentService.decryptSalt(row.encrypted_salt) };
  }

  if (circuitIdentifier === 'cgpa_at_least') {
    const c = await claim('CGPA');
    return {
      studentId: certificate.student_id,
      claimFieldKeys: ['CGPA'],
      circuitInput: {
        claim_commitment: c.commitment,
        threshold_scaled: String(statement.thresholdScaled),
        credential_binding_field: credentialBindingField.toString(),
        cgpa_scaled: String(CommitmentService.encodeCgpa(academicRecordVersion.cgpa)),
        salt: c.salt.toString(),
      },
    };
  }

  if (circuitIdentifier === 'qualification_match') {
    const c = await claim('QUALIFICATION');
    if (!statement.qualificationId) {
      throw new AppError('VALIDATION_ERROR', 'statement.qualificationId is required to build the QUALIFICATION_MATCH witness.', 400);
    }
    const expectedField = await CommitmentService.encodeQualificationId(statement.qualificationId);
    const actualField = await CommitmentService.encodeQualificationId(academicRecordVersion.qualification_id);
    return {
      studentId: certificate.student_id,
      claimFieldKeys: ['QUALIFICATION'],
      circuitInput: {
        claim_commitment: c.commitment,
        expected_qualification_id_field: expectedField.toString(),
        credential_binding_field: credentialBindingField.toString(),
        qualification_id_field: actualField.toString(),
        salt: c.salt.toString(),
      },
    };
  }

  if (circuitIdentifier === 'academic_eligibility') {
    // The circuit itself, its trusted-setup artifacts, and its zkp_circuits row all
    // already existed — only this witness-construction branch was ever missing.
    // Composite proof over all 4 already-committed claims in one shot,
    // exact public-input order per the circuit's own `component main {public [...]}` list.
    const [q, c, b, g] = await Promise.all([
      claim('QUALIFICATION'),
      claim('CGPA'),
      claim('BACKLOGS'),
      claim('GRADUATION_YEAR'),
    ]);
    if (!statement.qualificationId || statement.minimumCgpaScaled === undefined || statement.maximumBacklogs === undefined || statement.minimumGraduationYear === undefined) {
      throw new AppError(
        'VALIDATION_ERROR',
        'statement.qualificationId, minimumCgpaScaled, maximumBacklogs, and minimumGraduationYear are all required for academic_eligibility.',
        400,
      );
    }
    const expectedQualificationField = await CommitmentService.encodeQualificationId(statement.qualificationId);
    const actualQualificationField = await CommitmentService.encodeQualificationId(academicRecordVersion.qualification_id);
    return {
      studentId: certificate.student_id,
      claimFieldKeys: ['QUALIFICATION', 'CGPA', 'BACKLOGS', 'GRADUATION_YEAR'],
      circuitInput: {
        qualification_commitment: q.commitment,
        expected_qualification_id_field: expectedQualificationField.toString(),
        cgpa_commitment: c.commitment,
        minimum_cgpa_scaled: String(statement.minimumCgpaScaled),
        backlog_commitment: b.commitment,
        maximum_backlogs: String(statement.maximumBacklogs),
        graduation_year_commitment: g.commitment,
        minimum_graduation_year: String(statement.minimumGraduationYear),
        credential_binding_field: credentialBindingField.toString(),
        qualification_id_field: actualQualificationField.toString(),
        cgpa_scaled: String(CommitmentService.encodeCgpa(academicRecordVersion.cgpa)),
        backlogs: String(academicRecordVersion.backlogs),
        graduation_year: String(academicRecordVersion.graduation_year),
        salt_qualification: q.salt.toString(),
        salt_cgpa: c.salt.toString(),
        salt_backlogs: b.salt.toString(),
        salt_graduation_year: g.salt.toString(),
      },
    };
  }

  if (circuitIdentifier === 'backlogs_at_most') {
    const c = await claim('BACKLOGS');
    if (statement.maximumBacklogs === undefined) {
      throw new AppError('VALIDATION_ERROR', 'statement.maximumBacklogs is required to build the BACKLOGS_AT_MOST witness.', 400);
    }
    return {
      studentId: certificate.student_id,
      claimFieldKeys: ['BACKLOGS'],
      circuitInput: {
        claim_commitment: c.commitment,
        maximum_backlogs: String(statement.maximumBacklogs),
        credential_binding_field: credentialBindingField.toString(),
        backlogs: String(academicRecordVersion.backlogs),
        salt: c.salt.toString(),
      },
    };
  }

  if (circuitIdentifier === 'semester_at_least') {
    const c = await claim('SEMESTER');
    if (statement.minimumSemester === undefined) {
      throw new AppError('VALIDATION_ERROR', 'statement.minimumSemester is required to build the SEMESTER_AT_LEAST witness.', 400);
    }
    if (academicRecordVersion.current_semester === null) {
      throw new AppError('VALIDATION_ERROR', 'This certificate has no current_semester value to prove against.', 400);
    }
    return {
      studentId: certificate.student_id,
      claimFieldKeys: ['SEMESTER'],
      circuitInput: {
        claim_commitment: c.commitment,
        minimum_semester: String(statement.minimumSemester),
        credential_binding_field: credentialBindingField.toString(),
        semester: String(academicRecordVersion.current_semester),
        salt: c.salt.toString(),
      },
    };
  }

  throw new AppError('VALIDATION_ERROR', `Unsupported circuit: ${circuitIdentifier}.`, 400);
}

module.exports = { generateAndVerifyProof };
