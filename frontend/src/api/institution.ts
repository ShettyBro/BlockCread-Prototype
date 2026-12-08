/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { apiRequest, apiBaseUrl, getAccessToken, ApiClientError } from "./client";

export type InstitutionStats = {
  students: number;
  certificatesIssued: number;
  verifications: number;
  activeTemplates: number;
};

export type StudentRow = {
  id: string;
  student_identifier: string;
  first_name: string;
  middle_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
};

export type CertificateListItem = {
  id: string;
  certificateId: string;
  studentId: string;
  studentName: string;
  studentIdentifier: string;
  certificateType: string;
  status: string;
  issuedAt: string | null;
  createdAt: string;
};

export type CertificateType = {
  id: string;
  category: string;
  name: string;
  description: string | null;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  created_at: string;
  certificate_type_fields: { field_definition_id: string; required: boolean; credential_field_definitions: { field_key: string } }[];
};

export type CreateCertificateTypeInput = {
  category: string;
  name: string;
  description?: string;
  fieldDefinitions: { fieldDefinitionId: string; required: boolean }[];
};

export type CreateStudentInput = {
  studentIdentifier: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  dateOfBirth?: string;
};

export type AcademicRecordInput = {
  qualificationId: string;
  courseId: string;
  specializationId?: string;
  admissionYear?: number;
  graduationYear: number;
  courseDurationYears: number;
  currentSemester?: number;
  cgpa?: number;
  backlogs?: number;
};

export type AcademicRecord = {
  id: string;
  qualification_id: string;
  course_id: string;
  specialization_id: string | null;
  admission_year: number | null;
  graduation_year: number;
  course_duration_years: number;
  total_semesters: number;
  current_semester: number | null;
  cgpa: string | null;
  backlogs: number;
  status: "ACTIVE" | "INACTIVE" | "COMPLETED";
};

export type SemesterRecord = {
  id: string;
  semester_number: number;
  cgpa: string | null;
  backlogs: number;
  status: "ACTIVE" | "INACTIVE" | "COMPLETED";
};

export type SemesterRecordInput = { cgpa?: number; backlogs?: number; status?: "ACTIVE" | "INACTIVE" | "COMPLETED" };

export type TemplateFieldInput = {
  fieldKey: string;
  fieldType: "TEXT" | "QR_CODE" | "CERTIFICATE_ID";
  inputMode?: "MANUAL" | "DATA_BOUND";
  x: number;
  y: number;
  width?: number;
  height?: number;
  font?: string;
  fontSize?: number;
  alignment?: "LEFT" | "CENTER" | "RIGHT";
  italic?: boolean;
  underline?: boolean;
  required?: boolean;
  dataSource?: string;
  credentialFieldDefinitionId?: string;
  // Persisted in template_fields.formatting JSONB: see backend TemplateService.js for
  // why (the schema has no dedicated column for a MANUAL field's fixed value).
  manualText?: string;
};

export type CreateTemplateInput = {
  name: string;
  description?: string;
  category?: string;
  certificateTypeId?: string;
  widthPx: number;
  heightPx: number;
  orientation: "PORTRAIT" | "LANDSCAPE";
  fields: TemplateFieldInput[];
};

export type Template = {
  id: string;
  name: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  orientation: "PORTRAIT" | "LANDSCAPE";
  width_px: number;
  height_px: number;
  template_version: number;
  storage_object_id: string | null;
  created_at: string;
};

export type TemplateFieldRow = {
  id: string;
  field_key: string;
  field_type: "TEXT" | "QR_CODE" | "CERTIFICATE_ID";
  input_mode: "MANUAL" | "DATA_BOUND" | null;
  x: string;
  y: string;
  width: string | null;
  height: string | null;
  font: string | null;
  font_size: string | null;
  alignment: "LEFT" | "CENTER" | "RIGHT" | null;
  italic: boolean;
  underline: boolean;
  data_source: string | null;
  formatting: { manualText?: string } | null;
};

export type TemplateWithFields = Template & { fields: TemplateFieldRow[] };

export const institutionApi = {
  stats: () => apiRequest<InstitutionStats>("/api/v1/institution/stats"),

  students: () => apiRequest<{ items: StudentRow[] }>("/api/v1/institution/students").then((r) => r.items),
  student: (id: string) => apiRequest<StudentRow>(`/api/v1/institution/students/${id}`),
  createStudent: (input: CreateStudentInput) =>
    apiRequest<{ id: string; studentIdentifier: string; firstName: string; loginId: string; tempPassword: string }>(
      "/api/v1/institution/students",
      { method: "POST", body: input },
    ),
  resetStudentPassword: (studentId: string) =>
    apiRequest<{ loginId: string; tempPassword: string }>(`/api/v1/institution/students/${studentId}/reset-password`, {
      method: "POST",
    }),
  setStudentStatus: (studentId: string, status: "ACTIVE" | "SUSPENDED" | "DISABLED") =>
    apiRequest<{ id: string; status: string }>(`/api/v1/institution/students/${studentId}/status`, {
      method: "POST",
      body: { status },
    }),
  removeStudent: (studentId: string) =>
    apiRequest<{ id: string; status: string; revokedCertificateCount: number }>(
      `/api/v1/institution/students/${studentId}/remove`,
      { method: "POST" },
    ),
  updateStudentContact: (studentId: string, input: { email?: string; phone?: string }) =>
    apiRequest<StudentRow>(`/api/v1/institution/students/${studentId}/contact`, { method: "PATCH", body: input }),
  updateStudentName: (studentId: string, input: { firstName?: string; middleName?: string; lastName?: string }) =>
    apiRequest<{ student: StudentRow; affectedCertificateVersionIds: string[] }>(
      `/api/v1/institution/students/${studentId}/name`,
      { method: "PATCH", body: input },
    ),
  setAcademicRecord: (studentId: string, input: AcademicRecordInput) =>
    apiRequest(`/api/v1/institution/students/${studentId}/academic-record`, { method: "PUT", body: input }),
  academicRecord: (studentId: string) =>
    apiRequest<{ record: AcademicRecord | null; semesters: SemesterRecord[] }>(
      `/api/v1/institution/students/${studentId}/academic-record`,
    ),
  setSemesterRecord: (studentId: string, semester: number, input: SemesterRecordInput) =>
    apiRequest<{ semesterRecord: SemesterRecord }>(
      `/api/v1/institution/students/${studentId}/academic-record/semesters/${semester}`,
      { method: "PUT", body: input },
    ),

  createCertificateType: (input: CreateCertificateTypeInput) =>
    apiRequest<CertificateType>("/api/v1/institution/certificate-types", { method: "POST", body: input }),
  certificateTypes: () =>
    apiRequest<{ items: CertificateType[] }>("/api/v1/institution/certificate-types").then((r) => r.items),
  setCertificateTypeStatus: (id: string, status: "DRAFT" | "ACTIVE" | "ARCHIVED") =>
    apiRequest<CertificateType>(`/api/v1/institution/certificate-types/${id}/status`, { method: "POST", body: { status } }),

  createTemplate: (input: CreateTemplateInput) =>
    apiRequest<Template>("/api/v1/institution/templates", { method: "POST", body: input }),
  templates: () => apiRequest<{ items: Template[] }>("/api/v1/institution/templates").then((r) => r.items),
  template: (id: string) => apiRequest<TemplateWithFields>(`/api/v1/institution/templates/${id}`),
  templateBackgroundUrl: (id: string) => apiRequest<{ url: string }>(`/api/v1/institution/templates/${id}/background-url`),
  patchTemplate: (id: string, input: Partial<Pick<CreateTemplateInput, "name" | "description" | "category">>) =>
    apiRequest<Template>(`/api/v1/institution/templates/${id}`, { method: "PATCH", body: input }),
  replaceTemplateFields: (id: string, fields: TemplateFieldInput[]) =>
    apiRequest<Template>(`/api/v1/institution/templates/${id}/fields`, { method: "PUT", body: { fields } }),
  uploadTemplateBackground: (id: string, pngFile: File) =>
    apiRequest<Template>(`/api/v1/institution/templates/${id}/background`, {
      method: "POST",
      rawBody: pngFile,
      contentType: "image/png",
    }),
  activateTemplate: (id: string) =>
    apiRequest<Template>(`/api/v1/institution/templates/${id}/activate`, { method: "POST" }),
  deleteTemplate: (id: string) =>
    apiRequest<{ id: string; deleted: boolean }>(`/api/v1/institution/templates/${id}`, { method: "DELETE" }),
  archiveTemplate: (id: string) =>
    apiRequest<Template>(`/api/v1/institution/templates/${id}/archive`, { method: "POST" }),
  reactivateTemplate: (id: string) =>
    apiRequest<Template>(`/api/v1/institution/templates/${id}/reactivate`, { method: "POST" }),
  previewTemplate: (id: string) =>
    apiRequest<{ previewImageBase64: string; contentType: string }>(`/api/v1/institution/templates/${id}/preview`, {
      method: "POST",
    }),

  previewCertificate: (studentId: string, templateId: string) =>
    apiRequest<{ previewImageBase64: string; contentType: string; warnings?: string[] }>(
      "/api/v1/institution/certificates/preview",
      { method: "POST", body: { studentId, templateId } },
    ),
  issueCertificate: (
    input: { studentId: string; templateId: string; certificateTypeId?: string },
    idempotencyKey: string,
  ) =>
    apiRequest<{ certificate: { id: string; certificate_id: string; status: string }; job: { id: string }; idempotent: boolean }>(
      "/api/v1/institution/certificates/issue",
      { method: "POST", body: input, headers: { "Idempotency-Key": idempotencyKey } },
    ),
  certificates: (params?: { studentId?: string; q?: string }) => {
    const search = new URLSearchParams();
    if (params?.studentId) search.set("studentId", params.studentId);
    if (params?.q) search.set("q", params.q);
    const qs = search.toString();
    return apiRequest<{ items: CertificateListItem[] }>(`/api/v1/institution/certificates${qs ? `?${qs}` : ""}`).then((r) => r.items);
  },
  revokeCertificate: (certificateId: string, reasonCode: string, reasonText?: string) =>
    apiRequest(`/api/v1/institution/certificates/${certificateId}/revoke`, {
      method: "POST",
      body: { reasonCode, reasonText },
    }),
  certificateViewImage: (certificateDbId: string) =>
    apiRequest<{ url: string; expiresInSeconds: number }>(`/api/v1/institution/certificates/${certificateDbId}/view-image`, {
      method: "POST",
    }),
  // Binary response, not JSON: apiRequest can't handle this, so this fetches and checks
  // the auth/error envelope itself, same as apiRequest does, then hands back a Blob the
  // caller can push through a temporary <a download> to trigger a real file save.
  downloadCertificatePdf: async (certificateDbId: string): Promise<Blob> => {
    const res = await fetch(`${apiBaseUrl()}/api/v1/institution/certificates/${certificateDbId}/pdf`, {
      headers: { Authorization: `Bearer ${getAccessToken() ?? ""}` },
      credentials: "include",
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      const err = json?.error || { code: "INTERNAL_ERROR", message: "Couldn't download the certificate PDF." };
      throw new ApiClientError(err.code, err.message, res.status, json?.requestId);
    }
    return res.blob();
  },

  previewBulkIssuance: (templateId: string, selectionFilters: Record<string, unknown>) =>
    apiRequest<{
      totalSelected: number;
      validCount: number;
      invalidCount: number;
      students: { id: string; name: string; studentIdentifier: string; ready: boolean }[];
      sampleStudent: { id: string; name: string; studentIdentifier: string } | null;
      sampleImageBase64?: string;
      warnings?: string[];
    }>("/api/v1/institution/bulk-issuance/preview", {
      method: "POST",
      body: { templateId, selectionFilters },
    }),
  createBulkIssuance: (templateId: string, selectionFilters: Record<string, unknown>, idempotencyKey: string) =>
    apiRequest<{ batch: { id: string }; job: { id: string } }>("/api/v1/institution/bulk-issuance", {
      method: "POST",
      body: { templateId, selectionFilters },
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  retryFailedBulkIssuance: (batchId: string) =>
    apiRequest(`/api/v1/institution/bulk-issuance/${batchId}/retry-failed`, { method: "POST" }),

  getJob: (jobId: string) =>
    apiRequest<{
      id: string;
      status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";
      current_stage: string | null;
      progress_percent: string;
      error_code: string | null;
      error_message: string | null;
    }>(`/api/v1/institution/jobs/${jobId}`),
};
