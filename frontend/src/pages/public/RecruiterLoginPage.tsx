/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { RoleLoginPage } from "../../components/RoleLoginPage";
import { DesktopOnlyGate } from "../../components/DesktopOnlyGate";

export default function RecruiterLoginPage() {
  return (
    <DesktopOnlyGate>
      <RoleLoginPage
        roleLabel="Recruiter"
        tagline="Find eligible candidates and confirm their certificates."
        panelPath="/recruiter"
        expectedRoles={["RECRUITER"]}
      />
    </DesktopOnlyGate>
  );
}
