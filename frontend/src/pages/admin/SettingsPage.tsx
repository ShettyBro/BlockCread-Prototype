/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Pill } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi, type SystemStatus } from "../../api/admin";
import { ADMIN_NAV } from "./nav";

export default function SettingsPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi.systemStatus().then(setStatus).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load the current network config."));
  }, []);

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Settings">
      <p className="font-display text-lg">Blockchain network</p>
      {error && <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="mt-4 rounded-2xl border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <div className="flex items-center justify-between">
          <p className="text-xs text-ink-faint uppercase">Currently anchoring to</p>
          {status && <Pill tone={status.blockchain.reachable ? "success" : "danger"}>{status.blockchain.reachable ? "Reachable" : "Unreachable"}</Pill>}
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-xs">
          <dt className="text-ink-faint">Network</dt>
          <dd className="font-mono text-ink-muted">{status?.blockchain.network ?? "—"}</dd>
          <dt className="text-ink-faint">Chain ID</dt>
          <dd className="font-mono text-ink-muted">{status?.blockchain.chainId ?? "—"}</dd>
          <dt className="text-ink-faint">Contract</dt>
          <dd className="font-mono text-ink-muted break-all">{status?.blockchain.contractAddress ?? "—"}</dd>
          <dt className="text-ink-faint">Latest block seen</dt>
          <dd className="font-mono text-ink-muted">{status?.blockchain.blockNumber ?? "—"}</dd>
        </dl>
      </div>

      <p className="mt-4 text-xs text-ink-faint">
        Additional blockchain networks aren't supported yet — every certificate is anchored
        on the network shown above.
      </p>
    </PortalLayout>
  );
}
