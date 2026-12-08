/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { apiRequest } from "./client";

export type CatalogItem = { id: string; name: string };
export type CredentialFieldDefinition = { id: string; field_key: string; data_type: string; description: string | null };

export const catalogApi = {
  credentialFields: () =>
    apiRequest<{ items: CredentialFieldDefinition[] }>("/api/v1/catalog/credential-fields").then((r) => r.items),
  qualifications: () =>
    apiRequest<{ items: CatalogItem[] }>("/api/v1/catalog/qualifications").then((r) => r.items),
  courses: (qualificationId?: string) =>
    apiRequest<{ items: CatalogItem[] }>(`/api/v1/catalog/courses${qualificationId ? `?qualificationId=${qualificationId}` : ""}`).then(
      (r) => r.items,
    ),
  specializations: (courseId?: string) =>
    apiRequest<{ items: CatalogItem[] }>(`/api/v1/catalog/specializations${courseId ? `?courseId=${courseId}` : ""}`).then(
      (r) => r.items,
    ),
  createQualification: (name: string) =>
    apiRequest<CatalogItem>("/api/v1/catalog/qualifications", { method: "POST", body: { name } }),
  createCourse: (qualificationId: string, name: string, durationYears: number) =>
    apiRequest<CatalogItem & { duration_years: number; total_semesters: number }>("/api/v1/catalog/courses", {
      method: "POST",
      body: { qualificationId, name, durationYears },
    }),
  createSpecialization: (courseId: string, name: string) =>
    apiRequest<CatalogItem>("/api/v1/catalog/specializations", { method: "POST", body: { courseId, name } }),
};
