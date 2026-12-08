/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { RoleLoginPage } from "../../components/RoleLoginPage";

export default function AdminLoginPage() {
  return (
    <RoleLoginPage
      roleLabel="Admin"
      tagline="Platform administration — internal use only."
      panelPath="/admin"
      expectedRoles={["SUPER_ADMIN"]}
    />
  );
}
