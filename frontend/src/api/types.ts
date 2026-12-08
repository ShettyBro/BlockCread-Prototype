/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Matches the error codes the backend actually returns (RATE_LIMITED,
// AUTH_TOO_MANY_ATTEMPTS, IDEMPOTENCY_CONFLICT, etc. included).
export type ErrorCode =
  | "AUTH_INVALID_CREDENTIALS"
  | "AUTH_SESSION_EXPIRED"
  | "AUTH_SESSION_REUSED"
  | "AUTH_PASSWORD_RESET_REQUIRED"
  | "AUTH_TOO_MANY_ATTEMPTS"
  | "FORBIDDEN"
  | "TENANT_ACCESS_DENIED"
  | "RESOURCE_NOT_FOUND"
  | "VALIDATION_ERROR"
  | "IDEMPOTENCY_CONFLICT"
  | "TEMPLATE_INVALID"
  | "TEMPLATE_OVERFLOW"
  | "CERTIFICATE_NOT_FOUND"
  | "CERTIFICATE_REVOKED"
  | "CERTIFICATE_NOT_READY"
  | "CERTIFICATE_ARTIFACT_TOO_LARGE"
  | "ISSUANCE_FAILED"
  | "JOB_NOT_FOUND"
  | "JOB_EXPIRED"
  | "ELIGIBILITY_NOT_READY"
  | "CREDENTIAL_REQUEST_EXPIRED"
  | "CONSENT_REQUIRED"
  | "INFORMATION_EXPIRED"
  | "INSUFFICIENT_SCOPE"
  | "ZKP_NOT_AUTHORIZED"
  | "ZKP_INVALID"
  | "VC_NOT_AUTHORIZED"
  | "VP_NOT_AUTHORIZED"
  | "STORAGE_UNAVAILABLE"
  | "EXTERNAL_PROVIDER_TIMEOUT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export type Role =
  | "SUPER_ADMIN"
  | "INSTITUTION_ADMIN"
  | "ACADEMIC_MANAGER"
  | "PLACEMENT_OFFICER"
  | "STUDENT"
  | "RECRUITER";

export type AuthUser = {
  id: string;
  loginId: string;
  displayName: string;
  role: Role;
  institutionId: string | null;
  institutionName?: string | null;
  recruiterId: string | null;
  studentId: string | null;
};

// Public verification taxonomy: exactly 9 values, plus ISSUED which only ever appears
// internally (never returned to an external caller).
export type VerificationStatus =
  | "VALID"
  | "MALFORMED_ID"
  | "NOT_FOUND"
  | "TAMPERED"
  | "REVOKED"
  | "BLOCKCHAIN_UNCONFIRMED"
  | "STORAGE_UNAVAILABLE"
  | "VERIFICATION_UNAVAILABLE"
  | "INTERNAL_ERROR";

export type VerificationTechnicalDetails = {
  network: string | null;
  contractAddress: string | null;
  blockchainTransactionHash: string | null;
  blockNumber: number | null;
  credentialHash: string;
  signatureAlgorithm: string;
  signatureEncoding: string;
  curve: string;
  cryptographicProfile: string;
  merkleVerified: boolean;
};

export type VerificationResult = {
  status: VerificationStatus;
  authentic: boolean;
  certificateId?: string;
  institutionName?: string;
  studentName?: string;
  qualification?: string;
  course?: string;
  issuedAt?: string | null;
  webpUrl?: string;
  technicalDetails?: VerificationTechnicalDetails;
  revokedAt?: string | null;
  reasonCode?: string | null;
};
