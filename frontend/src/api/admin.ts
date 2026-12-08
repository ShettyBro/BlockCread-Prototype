/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { apiRequest } from "./client";

export type ApiScope =
  | "READ_BASIC_CREDENTIAL"
  | "READ_ACADEMIC_CREDENTIAL"
  | "READ_CERTIFICATE_STATUS"
  | "REQUEST_VERIFIABLE_CREDENTIAL"
  | "REQUEST_VERIFIABLE_PRESENTATION"
  | "REQUEST_ZKP_PROOF";

export type TenantScope = "GLOBAL_PLATFORM" | "INSTITUTION" | "RECRUITER";

export type CreateApiClientInput = {
  applicationName: string;
  organizationName: string;
  contactName?: string;
  contactEmail?: string;
  purpose?: string;
  scopes: ApiScope[];
  tenantScope?: TenantScope;
  institutionId?: string;
  recruiterId?: string;
  expiresAt?: string;
};

export type InstitutionStaffMember = {
  id: string;
  loginId: string;
  displayName: string;
  phone: string | null;
  role: "ACADEMIC_MANAGER" | "PLACEMENT_OFFICER";
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  createdAt: string;
};

export type ApiClientStatus = "ACTIVE" | "SUSPENDED" | "REVOKED";

export type AdminApiClient = {
  id: string;
  applicationName: string;
  organizationName: string;
  contactName: string | null;
  contactEmail: string | null;
  purpose: string | null;
  tenantScope: TenantScope;
  clientId: string;
  status: ApiClientStatus;
  expiresAt: string | null;
  createdAt: string;
  scopes: ApiScope[];
};

export type UpdateApiClientInput = {
  applicationName?: string;
  organizationName?: string;
  contactName?: string;
  contactEmail?: string;
  purpose?: string;
  status?: ApiClientStatus;
  expiresAt?: string | null;
};

export type AdminJob = {
  id: string;
  job_type: string;
  status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | string;
  current_stage: string | null;
  error_message: string | null;
  created_at: string;
};

export type TenantStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "DISABLED";

export type AdminInstitution = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  createdAt: string;
  adminUserId: string | null;
  adminLoginId: string | null;
  adminLastLoginAt: string | null;
  studentCount: number;
  certificatesIssued: number;
};

export type AdminRecruiter = {
  id: string;
  organizationName: string;
  status: TenantStatus;
  createdAt: string;
  hrUserId: string | null;
  hrLoginId: string | null;
  hrLastLoginAt: string | null;
  jobCount: number;
};

export type PlatformMetrics = {
  institutions: { total: number; byStatus: Record<string, number> };
  recruiters: { total: number; byStatus: Record<string, number> };
  students: { total: number };
  certificates: { total: number; byStatus: Record<string, number> };
  verifications: { total: number; last24h: number; last30d: number };
  backgroundJobs: { total: number; byStatus: Record<string, number> };
  zkpProofs: { total: number; byStatus: Record<string, number> };
  apiClientsActive: number;
};

export type SystemStatus = {
  database: { reachable: boolean; latencyMs: number | null };
  blockchain: {
    reachable: boolean;
    blockNumber: number | null;
    latencyMs: number | null;
    network: string | null;
    chainId: string | null;
    contractAddress: string | null;
  };
  process: { uptimeSeconds: number; nodeVersion: string; memoryUsedMb: number };
};

export type AuditLogEntry = {
  id: string;
  actorType: string;
  actorLoginId: string | null;
  actorDisplayName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  institutionId: string | null;
  createdAt: string;
};

export const adminApi = {
  createInstitution: (name: string, adminName: string, phone?: string) =>
    apiRequest<{
      institution: { id: string; institutionCode: string; name: string; slug: string; status: string };
      admin: { id: string; loginId: string; tempPassword: string };
    }>("/api/v1/admin/institutions", {
      method: "POST",
      body: { name, adminName, phone },
    }),
  createInstitutionUser: (institutionId: string, name: string, role: "ACADEMIC_MANAGER" | "PLACEMENT_OFFICER", phone?: string) =>
    apiRequest<{ id: string; loginId: string; tempPassword: string }>(`/api/v1/admin/institutions/${institutionId}/users`, {
      method: "POST",
      body: { name, phone, role },
    }),
  institutionUsers: (institutionId: string) =>
    apiRequest<{ items: InstitutionStaffMember[] }>(`/api/v1/admin/institutions/${institutionId}/users`).then((r) => r.items),
  setInstitutionUserStatus: (institutionId: string, staffId: string, status: "ACTIVE" | "SUSPENDED" | "DISABLED") =>
    apiRequest<{ id: string; status: string }>(`/api/v1/admin/institutions/${institutionId}/users/${staffId}/status`, {
      method: "POST",
      body: { status },
    }),
  createRecruiter: (organizationName: string, hrName: string, hrPhone?: string, officialWebsite?: string) =>
    apiRequest<{
      recruiter: { id: string; organizationName: string; status: string };
      hrUser: { id: string; loginId: string; tempPassword: string };
    }>("/api/v1/admin/recruiters", {
      method: "POST",
      body: { organizationName, hrName, hrPhone, officialWebsite },
    }),
  jobs: () => apiRequest<{ items: AdminJob[] }>("/api/v1/admin/jobs").then((r) => r.items),
  retryJob: (id: string) => apiRequest(`/api/v1/admin/jobs/${id}/retry`, { method: "POST" }),
  createApiClient: (input: CreateApiClientInput) =>
    apiRequest<{ id: string; clientId: string; clientSecret: string; scopes: ApiScope[] }>("/api/v1/admin/api-clients", {
      method: "POST",
      body: input,
    }),
  rotateApiClientSecret: (id: string) =>
    apiRequest<{ clientSecret: string }>(`/api/v1/admin/api-clients/${id}/rotate-secret`, { method: "POST" }),
  apiClients: () => apiRequest<{ items: AdminApiClient[] }>("/api/v1/admin/api-clients").then((r) => r.items),
  updateApiClient: (id: string, input: UpdateApiClientInput) =>
    apiRequest<{ id: string; status: ApiClientStatus; expiresAt: string | null }>(`/api/v1/admin/api-clients/${id}`, {
      method: "PATCH",
      body: input,
    }),
  deleteApiClient: (id: string) =>
    apiRequest<{ id: string; deleted: boolean }>(`/api/v1/admin/api-clients/${id}`, { method: "DELETE" }),

  institutions: () => apiRequest<{ items: AdminInstitution[] }>("/api/v1/admin/institutions").then((r) => r.items),
  setInstitutionStatus: (id: string, status: TenantStatus) =>
    apiRequest<{ id: string; status: TenantStatus }>(`/api/v1/admin/institutions/${id}/status`, {
      method: "PATCH",
      body: { status },
    }),
  recruiters: () => apiRequest<{ items: AdminRecruiter[] }>("/api/v1/admin/recruiters").then((r) => r.items),
  setRecruiterStatus: (id: string, status: TenantStatus) =>
    apiRequest<{ id: string; status: TenantStatus }>(`/api/v1/admin/recruiters/${id}/status`, {
      method: "PATCH",
      body: { status },
    }),
  resetUserPassword: (userId: string) =>
    apiRequest<{ loginId: string; tempPassword: string }>(`/api/v1/admin/users/${userId}/reset-password`, {
      method: "POST",
    }),
  metrics: () => apiRequest<PlatformMetrics>("/api/v1/admin/metrics"),
  auditLog: (limit = 50) => apiRequest<{ items: AuditLogEntry[] }>(`/api/v1/admin/audit-log?limit=${limit}`).then((r) => r.items),
  systemStatus: () => apiRequest<SystemStatus>("/api/v1/admin/system-status"),
};
