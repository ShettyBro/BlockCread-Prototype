/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Canonical, backend-resolvable data-bound fields. key matches exactly the fieldValues
// keys ArtifactService.processCertificateArtifacts / PreviewService build at real
// issuance/preview time: a field bound to anything outside this list would silently
// render blank on the real certificate. catalogKey is the matching
// credential_field_definitions.field_key. trg_validate_template_field_reference
// requires every DATA_BOUND field to reference a real row there, resolved at runtime via
// GET /catalog/credential-fields rather than hardcoding UUIDs here.
export const DATA_FIELDS: { label: string; key: string; catalogKey: string }[] = [
  { label: "Student Name", key: "name", catalogKey: "STUDENT_NAME" },
  { label: "Student Identifier", key: "student_identifier", catalogKey: "STUDENT_IDENTIFIER" },
  { label: "Domain", key: "qualification", catalogKey: "QUALIFICATION" },
  { label: "Course", key: "course", catalogKey: "COURSE" },
  { label: "Specialization", key: "specialization", catalogKey: "SPECIALIZATION" },
  { label: "Semester", key: "semester", catalogKey: "SEMESTER" },
  { label: "CGPA", key: "cgpa", catalogKey: "CGPA" },
  { label: "Backlogs", key: "backlogs", catalogKey: "BACKLOGS" },
  { label: "Graduation Year", key: "graduation_year", catalogKey: "GRADUATION_YEAR" },
  { label: "Institution Name", key: "institution_name", catalogKey: "INSTITUTION_NAME" },
];

export type EditorField = {
  id: string;
  kind: "text" | "verification";
  inputMode: "MANUAL" | "DATA_BOUND";
  manualText: string;
  dataSource: string;
  x: number;
  y: number;
  width: number;
  height: number;
  order: number;
  font: string;
  fontSize: number;
  alignment: "LEFT" | "CENTER" | "RIGHT";
  italic: boolean;
  underline: boolean;
};

export const FONTS = ["Helvetica", "Times New Roman", "Georgia", "Arial", "Roboto"] as const;

// Below this, a QR code stops reliably scanning on a phone camera.
export const MIN_QR_SIZE = 0.1;
export const MIN_TEXT_SIZE = 0.03;
export const SNAP_THRESHOLD = 0.012;

export function dataFieldLabel(key: string) {
  return DATA_FIELDS.find((d) => d.key === key)?.label ?? key;
}
