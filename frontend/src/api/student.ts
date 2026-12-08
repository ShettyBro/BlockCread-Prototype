/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { apiRequest } from "./client";

export type MyCertificate = {
  id: string;
  certificateId: string;
  status: string;
  certificateType: string;
  issuedAt: string | null;
  qualification?: string;
  course?: string;
};

// Matches the real credential_request_status enum. INFORMATION_DELIVERED is what
// approving actually sets (delivery happens synchronously in the same call, so a
// separate "APPROVED"-then-"delivered" step never really exists): the UI still calls
// it "Approved" to the student, since from their side that's exactly what happened.
export type CredentialRequestStatus =
  | "PENDING_STUDENT"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED"
  | "INFORMATION_DELIVERED"
  | "INFORMATION_EXPIRED"
  | "REVOKED";

export type StudentCredentialRequest = {
  id: string;
  status: CredentialRequestStatus;
  organizationName: string;
  jobTitle: string | null;
  purpose: string | null;
  requestedClaims: string[];
  requestedProofs: string[];
  approvedClaims: string[];
  approvedProofs: string[];
  requestedAt: string;
  expiresAt: string;
  respondedAt: string | null;
};

export type StudentJob = {
  id: string;
  title: string;
  description: string | null;
  applicationUrl: string | null;
  organizationName: string;
  publishedAt: string | null;
  expiresAt: string | null;
  eligibility: "ELIGIBLE" | "NOT_ELIGIBLE" | "UNKNOWN";
};

export type ApproveCredentialRequestInput = {
  approvedClaims: string[];
  approvedProofs: string[];
  proveOnlyClaims?: string[];
  skillsText?: string;
};

export type StudentProfile = {
  fullName: string;
  studentIdentifier: string;
  email: string | null;
  phone: string | null;
  institutionName: string;
  domain: string | null;
  course: string | null;
  specialization: string | null;
  currentSemester: number | null;
  totalSemesters: number | null;
  cgpa: number | null;
  backlogs: number | null;
  graduationYear: number | null;
};

export const studentApi = {
  certificates: () => apiRequest<{ items: MyCertificate[] }>("/api/v1/student/certificates"),
  profile: () => apiRequest<StudentProfile>("/api/v1/student/profile"),
  certificate: (id: string) => apiRequest<MyCertificate>(`/api/v1/student/certificates/${id}`),
  viewImage: (id: string) =>
    apiRequest<{ url: string; expiresInSeconds: number }>(`/api/v1/student/certificates/${id}/view-image`, { method: "POST" }),

  jobs: () => apiRequest<{ items: StudentJob[] }>("/api/v1/student/jobs").then((r) => r.items),

  credentialRequests: () =>
    apiRequest<{ items: StudentCredentialRequest[] }>("/api/v1/student/credential-requests").then((r) => r.items),
  approveCredentialRequest: (id: string, input: ApproveCredentialRequestInput) =>
    apiRequest<{ zkpResults?: { claim: string; satisfied: boolean }[] }>(
      `/api/v1/student/credential-requests/${id}/approve`,
      { method: "POST", body: input },
    ),
  rejectCredentialRequest: (id: string, reason?: string) =>
    apiRequest(`/api/v1/student/credential-requests/${id}/reject`, { method: "POST", body: { reason } }),
};
