/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import type { Role } from "../../api/types";

// Institution Admin, Academic Manager, and Placement Officer all log into the same
// /institution portal, but the backend restricts most write actions to specific roles
// (template/certificate/issuance/revocation: INSTITUTION_ADMIN only; student creation and
// academic records: ACADEMIC_MANAGER only). Showing every nav item to every role meant a
// Manager or Placement Officer would click a link the backend immediately rejects,
// landing back at the login screen. This filters the sidebar to match what a role can
// actually do, matching RequireAuth's own per-route role lists in App.tsx.
export function getInstitutionNav(role: Role | undefined) {
  const base = [
    { label: "Overview", to: "/institution" },
    { label: "Students", to: "/institution/students" },
  ];
  if (role === "INSTITUTION_ADMIN") {
    return [
      ...base,
      { label: "Certificate types", to: "/institution/certificate-types" },
      { label: "Certificate designs", to: "/institution/templates" },
      { label: "Issue a certificate", to: "/institution/issue" },
      { label: "Bulk issuance", to: "/institution/bulk-issuance" },
      { label: "Staff", to: "/institution/staff" },
    ];
  }
  if (role === "PLACEMENT_OFFICER") {
    return [...base, { label: "Eligible candidates", to: "/institution/eligible-candidates" }];
  }
  return base;
}
