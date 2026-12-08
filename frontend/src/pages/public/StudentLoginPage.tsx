/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { RoleLoginPage } from "../../components/RoleLoginPage";

export default function StudentLoginPage() {
  return (
    <RoleLoginPage
      roleLabel="Student"
      tagline="See your certificates and control who gets to view them."
      panelPath="/student"
      expectedRoles={["STUDENT"]}
    />
  );
}
