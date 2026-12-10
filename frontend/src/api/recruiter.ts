/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { apiRequest } from "./client";

export type RequirementType = "QUALIFICATION" | "COURSE" | "SPECIALIZATION" | "MIN_CGPA" | "MAX_BACKLOGS" | "GRADUATION_YEAR" | "SEMESTER";
export type NumericOperator = "EQ" | "NEQ" | "GT" | "GTE" | "LT" | "LTE";

export type Requirement =
  | { type: "QUALIFICATION" | "COURSE" | "SPECIALIZATION"; operator: "IN"; catalogIds: string[] }
  | { type: "MIN_CGPA" | "MAX_BACKLOGS" | "GRADUATION_YEAR" | "SEMESTER"; operator: NumericOperator; value: { value: number } };

export type RequirementGroup = { name: string; logic: "ALL" | "ANY"; requirements: Requirement[] };

export type Job = {
  id: string;
  title: string;
  description: string | null;
  application_url: string | null;
  status: "DRAFT" | "PUBLISHED" | "EXPIRED" | "ARCHIVED";
  expires_at: string | null;
  created_at: string;
};

export type EligibleCandidate = {
  studentId: string;
  studentName: string;
  institutionId: string;
  institutionName: string;
  // Only populated for the Placement Officer's own-institution view: never for a
  // recruiter (see EligibilityService.listEligibleCandidates on the backend).
  currentSemester?: number | null;
  courseName?: string;
};

// The 5 real, active circuits and the exact statement shape
// ZKPService.buildCircuitInput expects for each, taken directly from
// backend/src/services/ZKPService.js.
export type CircuitIdentifier =
  | "cgpa_at_least"
  | "qualification_match"
  | "academic_eligibility"
  | "backlogs_at_most"
  | "semester_at_least";

export type CredentialRequestRow = {
  id: string;
  job_id: string | null;
  student_id: string;
  status: "PENDING_STUDENT" | "APPROVED" | "REJECTED" | "EXPIRED";
  requested_claims: string[];
  requested_proofs: string[];
  approved_claims: string[];
  approved_proofs: string[];
  purpose: string | null;
  delivered_payload_storage_object_id: string | null;
  created_at: string;
  expires_at: string;
};

export type RecruiterVerification = {
  status: "VALID" | "INVALID" | "FAILED";
  verified_at: string;
  fresh_until: string;
};

export type ProofResult = {
  circuitIdentifier: string;
  protocol: string;
  curve: string;
  cached?: boolean;
};

export const recruiterApi = {
  jobs: () => apiRequest<{ items: Job[] }>("/api/v1/recruiter/jobs"),
  job: (id: string) => apiRequest<Job>(`/api/v1/recruiter/jobs/${id}`),
  createJob: (title: string, description: string, applicationUrl: string, requirementGroups: RequirementGroup[]) =>
    apiRequest<Job>("/api/v1/recruiter/jobs", { method: "POST", body: { title, description, applicationUrl, requirementGroups } }),
  updateJob: (id: string, patch: Partial<Pick<Job, "title" | "description" | "application_url">>) =>
    apiRequest<Job>(`/api/v1/recruiter/jobs/${id}`, { method: "PATCH", body: patch }),
  publishJob: (id: string, expiresAt: string) =>
    apiRequest<Job>(`/api/v1/recruiter/jobs/${id}/publish`, { method: "POST", body: { expiresAt } }),
  extendJob: (id: string, expiresAt: string) =>
    apiRequest<Job>(`/api/v1/recruiter/jobs/${id}/extend`, { method: "POST", body: { expiresAt } }),
  archiveJob: (id: string) => apiRequest<Job>(`/api/v1/recruiter/jobs/${id}/archive`, { method: "POST" }),
  refreshEligibility: (id: string) => apiRequest(`/api/v1/recruiter/jobs/${id}/eligibility/refresh`, { method: "POST" }),
  eligibility: (id: string) => apiRequest<{ items: EligibleCandidate[] }>(`/api/v1/recruiter/jobs/${id}/eligibility`),

  createCredentialRequest: (
    jobId: string | undefined,
    studentId: string,
    requestedClaims: string[],
    requestedProofs: string[],
    purpose?: string,
  ) =>
    apiRequest<{ id: string; status: string }>("/api/v1/recruiter/credential-requests", {
      method: "POST",
      body: { jobId, studentId, requestedClaims, requestedProofs, purpose },
    }),
  credentialRequests: () =>
    apiRequest<{ items: CredentialRequestRow[] }>("/api/v1/recruiter/credential-requests").then((r) => r.items),
  receivedInformation: (id: string) => apiRequest<Record<string, unknown>>(`/api/v1/recruiter/credential-requests/${id}/received`),
  verifyCredentialRequest: (id: string) =>
    apiRequest<RecruiterVerification>(`/api/v1/recruiter/credential-requests/${id}/verify`, { method: "POST" }),
  requestProof: (id: string, circuitIdentifier: CircuitIdentifier, statement: Record<string, unknown>) =>
    apiRequest<ProofResult>(`/api/v1/recruiter/credential-requests/${id}/proof`, {
      method: "POST",
      body: { circuitIdentifier, statement },
    }),
};
