/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');

const ENGINE_VERSION = 'v1';

const NUMERIC_FIELD_BY_TYPE = {
  MIN_CGPA: 'cgpa',
  MAX_BACKLOGS: 'backlogs',
  GRADUATION_YEAR: 'graduation_year',
  SEMESTER: 'current_semester',
};
const CATALOG_FIELD_BY_TYPE = {
  QUALIFICATION: 'qualification_id',
  COURSE: 'course_id',
  SPECIALIZATION: 'specialization_id',
};

function compare(operator, academicValue, expected) {
  const a = Number(academicValue);
  const b = Number(expected);
  switch (operator) {
    case 'EQ':
      return a === b;
    case 'NEQ':
      return a !== b;
    case 'GT':
      return a > b;
    case 'GTE':
      return a >= b;
    case 'LT':
      return a < b;
    case 'LTE':
      return a <= b;
    default:
      throw new Error(`Unsupported numeric operator: ${operator}`);
  }
}

// NULL academic value against any requirement -> UNKNOWN. Never included in
// the eligible list.
function evaluateRequirement(requirement, academicRecordVersion, catalogOptionIdsByRequirement) {
  const base = { requirementId: requirement.id, type: requirement.requirement_type, operator: requirement.operator };

  if (CATALOG_FIELD_BY_TYPE[requirement.requirement_type]) {
    const field = CATALOG_FIELD_BY_TYPE[requirement.requirement_type];
    const academicValue = academicRecordVersion[field];
    if (academicValue === null || academicValue === undefined) {
      return { ...base, outcome: 'UNKNOWN' };
    }
    const allowedIds = catalogOptionIdsByRequirement.get(requirement.id) || [];
    // Catalog requirements always use IN semantics regardless of operator.
    return { ...base, outcome: allowedIds.includes(academicValue) ? 'PASS' : 'FAIL' };
  }

  const field = NUMERIC_FIELD_BY_TYPE[requirement.requirement_type];
  const academicValue = academicRecordVersion[field];
  if (academicValue === null || academicValue === undefined) {
    return { ...base, outcome: 'UNKNOWN' };
  }
  const expected = requirement.value?.value;
  return { ...base, outcome: compare(requirement.operator, academicValue, expected) ? 'PASS' : 'FAIL' };
}

// Three-valued (Kleene) logic: any individual UNKNOWN excludes a candidate, but ALL/ANY
// combination still needs a group-level tri-state rule. Kleene logic is the standard,
// principled extension of ALL/ANY to a PASS/FAIL/UNKNOWN domain: for ALL, any FAIL
// dominates (short-circuits to FAIL) before any UNKNOWN can promote the result; for
// ANY, any PASS dominates over UNKNOWN.
function combineOutcomes(logic, outcomes) {
  if (logic === 'ALL') {
    if (outcomes.some((o) => o === 'FAIL')) return 'FAIL';
    if (outcomes.some((o) => o === 'UNKNOWN')) return 'UNKNOWN';
    return 'PASS';
  }
  // ANY
  if (outcomes.some((o) => o === 'PASS')) return 'PASS';
  if (outcomes.some((o) => o === 'UNKNOWN')) return 'UNKNOWN';
  return 'FAIL';
}

function outcomeToResult(outcome) {
  if (outcome === 'PASS') return 'ELIGIBLE';
  if (outcome === 'FAIL') return 'NOT_ELIGIBLE';
  return 'UNKNOWN';
}

// Deterministic evaluation for one student against one job. Requires the student to
// already have a current academic_record_version: eligibility_evaluation_
// snapshots.academic_record_version_id is NOT NULL, so a student with no academic
// record cannot be evaluated at all (naturally excluded, not an UNKNOWN evaluation).
async function evaluateStudentForJob(job, groups, requirementsByGroup, catalogOptionIdsByRequirement, student) {
  const academicRecord = await prisma.academic_records.findUnique({ where: { student_id: student.id } });
  if (!academicRecord || !academicRecord.current_version_id) {
    return null;
  }
  const academicRecordVersion = await prisma.academic_record_versions.findUnique({
    where: { id: academicRecord.current_version_id },
  });
  if (!academicRecordVersion) {
    return null;
  }

  const matched = [];
  const failed = [];
  const unknown = [];
  const groupOutcomes = [];

  for (const group of groups) {
    const requirements = requirementsByGroup.get(group.id) || [];
    const requirementOutcomes = requirements.map((requirement) => {
      const evaluated = evaluateRequirement(requirement, academicRecordVersion, catalogOptionIdsByRequirement);
      if (evaluated.outcome === 'PASS') matched.push(evaluated);
      else if (evaluated.outcome === 'FAIL') failed.push(evaluated);
      else unknown.push(evaluated);
      return evaluated.outcome;
    });
    groupOutcomes.push(combineOutcomes(group.logic, requirementOutcomes));
  }

  // Top-level combination across groups is always ALL.
  const finalOutcome = combineOutcomes('ALL', groupOutcomes);

  return {
    result: outcomeToResult(finalOutcome),
    academicRecordVersionId: academicRecordVersion.id,
    matched,
    failed,
    unknown,
  };
}

// Recalculates eligibility for every student across every institution (recruiters see
// eligible candidates across institutions), persists an immutable snapshot per
// evaluation, and upserts the current eligibility_results row.
async function refreshEligibilityForJob(jobId) {
  const job = await prisma.jobs.findUnique({ where: { id: jobId } });
  if (!job) return { evaluated: 0 };

  const groups = await prisma.job_requirement_groups.findMany({ where: { job_id: jobId } });
  const requirements = await prisma.job_requirements.findMany({ where: { job_id: jobId } });
  const requirementsByGroup = new Map();
  for (const r of requirements) {
    if (!requirementsByGroup.has(r.group_id)) requirementsByGroup.set(r.group_id, []);
    requirementsByGroup.get(r.group_id).push(r);
  }

  const catalogOptions = await prisma.job_requirement_catalog_options.findMany({
    where: { job_requirement_id: { in: requirements.map((r) => r.id) } },
  });
  const catalogOptionIdsByRequirement = new Map();
  for (const opt of catalogOptions) {
    const id = opt.qualification_id || opt.course_id || opt.specialization_id;
    if (!catalogOptionIdsByRequirement.has(opt.job_requirement_id)) {
      catalogOptionIdsByRequirement.set(opt.job_requirement_id, []);
    }
    catalogOptionIdsByRequirement.get(opt.job_requirement_id).push(id);
  }

  const students = await prisma.students.findMany({ where: { status: 'ACTIVE' } });

  let evaluated = 0;
  for (const student of students) {
    const outcome = await evaluateStudentForJob(job, groups, requirementsByGroup, catalogOptionIdsByRequirement, student);
    if (!outcome) continue; // no academic record yet: not evaluable, silently skipped

    const snapshot = await prisma.eligibility_evaluation_snapshots.create({
      data: {
        job_id: jobId,
        student_id: student.id,
        academic_record_version_id: outcome.academicRecordVersionId,
        requirement_snapshot: { groups: groups.map((g) => ({ id: g.id, logic: g.logic })) },
        matched_requirements: outcome.matched,
        failed_requirements: outcome.failed,
        unknown_requirements: outcome.unknown,
        result: outcome.result,
        evaluation_engine_version: ENGINE_VERSION,
        job_requirement_version: job.requirement_version,
      },
    });

    await prisma.eligibility_results.upsert({
      where: { job_id_student_id: { job_id: jobId, student_id: student.id } },
      create: {
        job_id: jobId,
        student_id: student.id,
        latest_evaluation_id: snapshot.id,
        result: outcome.result,
      },
      update: {
        latest_evaluation_id: snapshot.id,
        result: outcome.result,
        evaluated_at: new Date(),
      },
    });

    evaluated += 1;
  }

  return { evaluated };
}

// Recruiters never receive student details beyond the eligible list: institution name
// + student name only, before a credential request.
//
// Active eligibility and new credential requests are allowed only while
// status = PUBLISHED AND expires_at > NOW. A DRAFT or expired job must never surface
// its eligible-candidate list, to any caller; the underlying evaluation/snapshot
// machinery is unaffected, this only gates what's returned here.
async function listEligibleCandidates(jobId, institutionId) {
  const job = await prisma.jobs.findUnique({ where: { id: jobId } });
  if (!job || job.status !== 'PUBLISHED' || !job.expires_at || job.expires_at <= new Date()) {
    return [];
  }

  const results = await prisma.eligibility_results.findMany({
    where: {
      job_id: jobId,
      result: 'ELIGIBLE',
      ...(institutionId ? { students: { institution_id: institutionId } } : {}),
    },
    include: { students: { include: { institutions: true } } },
  });

  // Current semester + course are only included on the institutionId-scoped path (the
  // Placement Officer route above; own-institution staff looking at their own students
  // already have full roster access via the Students page), never on the
  // cross-institution RECRUITER path, which stays at the minimal name+institution
  // shape the comment above documents.
  let academicByStudentId = new Map();
  if (institutionId && results.length > 0) {
    const academicRecords = await prisma.academic_records.findMany({
      where: { student_id: { in: results.map((r) => r.student_id) }, current_version_id: { not: null } },
    });
    const versions = await prisma.academic_record_versions.findMany({
      where: { id: { in: academicRecords.map((r) => r.current_version_id) } },
      include: { course_catalog: true },
    });
    const versionById = new Map(versions.map((v) => [v.id, v]));
    academicByStudentId = new Map(
      academicRecords.map((r) => [r.student_id, versionById.get(r.current_version_id)]).filter(([, v]) => v),
    );
  }

  return results.map((r) => {
    const academic = academicByStudentId.get(r.student_id);
    return {
      studentId: r.student_id,
      studentName: [r.students.first_name, r.students.last_name].filter(Boolean).join(' '),
      institutionId: r.students.institution_id,
      institutionName: r.students.institutions.name,
      evaluatedAt: r.evaluated_at,
      ...(academic
        ? { currentSemester: academic.current_semester, courseName: academic.course_catalog.name }
        : {}),
    };
  });
}

module.exports = { refreshEligibilityForJob, listEligibleCandidates };
