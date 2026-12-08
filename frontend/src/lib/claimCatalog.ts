/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// The exact claim keys ConsentService.js's claimValue() (backend) understands, plus
// SKILLS (student-typed free text, not certificate-backed). Shared between the
// recruiter's request-creation picker and the student's request-review screen so both
// sides always agree on what a given key actually means.
export type ClaimKey =
  | "STUDENT_NAME"
  | "STUDENT_IDENTIFIER"
  | "QUALIFICATION"
  | "COURSE"
  | "SPECIALIZATION"
  | "SEMESTER"
  | "CGPA"
  | "BACKLOGS"
  | "GRADUATION_YEAR"
  | "INSTITUTION_NAME"
  | "SKILLS";

export const CLAIM_LABELS: Record<ClaimKey, string> = {
  STUDENT_NAME: "Full name",
  STUDENT_IDENTIFIER: "Student ID",
  QUALIFICATION: "Domain",
  COURSE: "Course",
  SPECIALIZATION: "Specialization",
  SEMESTER: "Semester",
  CGPA: "CGPA",
  BACKLOGS: "Backlogs",
  GRADUATION_YEAR: "Graduation year",
  INSTITUTION_NAME: "Institution name",
  SKILLS: "Skills",
};

export const ALL_CLAIM_KEYS = Object.keys(CLAIM_LABELS) as ClaimKey[];

// These four have a real ZKP circuit behind them (cgpa_at_least, backlogs_at_most,
// semester_at_least, qualification_match): the only claims a student can choose to
// prove without sharing the exact value, instead of disclosing outright.
export const PROVABLE_CLAIM_KEYS: ClaimKey[] = ["CGPA", "BACKLOGS", "SEMESTER", "QUALIFICATION"];

export function isProvable(key: string): key is (typeof PROVABLE_CLAIM_KEYS)[number] {
  return (PROVABLE_CLAIM_KEYS as string[]).includes(key);
}

export function claimLabel(key: string): string {
  return CLAIM_LABELS[key as ClaimKey] ?? key;
}
