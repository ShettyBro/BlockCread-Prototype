/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { StatCard, Pill } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi, type PlatformMetrics, type SystemStatus } from "../../api/admin";
import { ADMIN_NAV } from "./nav";

export default function OverviewPage() {
  const { user } = useAuth();
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    setError(null);
    adminApi.metrics().then(setMetrics).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load metrics."));
    adminApi.systemStatus().then(setStatus).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load system status."));
  }

  useEffect(reload, []);

  const byStatus = (m?: Record<string, number>, key?: string) => (m && key ? (m[key] ?? 0) : 0);

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Overview">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg">Platform metrics</p>
        <Button size="sm" variant="secondary" onClick={reload}>Refresh</Button>
      </div>
      {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Institutions" value={metrics ? String(metrics.institutions.total) : "—"} hint={metrics ? `${byStatus(metrics.institutions.byStatus, "ACTIVE")} active` : undefined} />
        <StatCard label="Recruiters" value={metrics ? String(metrics.recruiters.total) : "—"} hint={metrics ? `${byStatus(metrics.recruiters.byStatus, "ACTIVE")} active` : undefined} />
        <StatCard label="Students" value={metrics ? String(metrics.students.total) : "—"} />
        <StatCard label="Certificates valid" value={metrics ? String(byStatus(metrics.certificates.byStatus, "VALID")) : "—"} hint={metrics ? `${metrics.certificates.total} total issued` : undefined} />
        <StatCard label="Verifications (24h)" value={metrics ? String(metrics.verifications.last24h) : "—"} hint={metrics ? `${metrics.verifications.total} all-time` : undefined} />
        <StatCard label="Background jobs failed" value={metrics ? String(byStatus(metrics.backgroundJobs.byStatus, "FAILED")) : "—"} hint={metrics ? `${metrics.backgroundJobs.total} total` : undefined} />
        <StatCard label="ZKP proofs" value={metrics ? String(metrics.zkpProofs.total) : "—"} hint={metrics ? `${byStatus(metrics.zkpProofs.byStatus, "READY") + byStatus(metrics.zkpProofs.byStatus, "VERIFIED")} ready/verified` : undefined} />
        <StatCard label="API clients active" value={metrics ? String(metrics.apiClientsActive) : "—"} />
      </div>

      <p className="mt-8 font-display text-lg">System status</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <StatusCard
          label="Database"
          ok={status?.database.reachable}
          detail={status?.database.reachable ? `${status.database.latencyMs} ms` : status ? "Unreachable" : undefined}
        />
        <StatusCard
          label={`Blockchain${status?.blockchain.network ? ` (${status.blockchain.network})` : ""}`}
          ok={status?.blockchain.reachable}
          detail={status?.blockchain.reachable ? `Block ${status.blockchain.blockNumber} · ${status.blockchain.latencyMs} ms` : status ? "Unreachable" : undefined}
        />
        <StatusCard
          label="Backend process"
          ok={status ? true : undefined}
          detail={status ? `Up ${formatUptime(status.process.uptimeSeconds)} · ${status.process.memoryUsedMb} MB · Node ${status.process.nodeVersion}` : undefined}
        />
      </div>
      <p className="mt-3 text-xs text-ink-faint">
        Instance-level infrastructure metrics (CPU, host memory, environment health) live in
        the AWS Elastic Beanstalk console — this panel only reports what the application
        itself can see, to keep the backend deployable on any Docker host.
      </p>
    </PortalLayout>
  );
}

function StatusCard({ label, ok, detail }: { label: string; ok?: boolean; detail?: string }) {
  return (
    <div className="rounded-2xl border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-faint">{label}</p>
        {ok === undefined ? (
          <span className="text-xs text-ink-faint">…</span>
        ) : (
          <Pill tone={ok ? "success" : "danger"}>{ok ? "Healthy" : "Down"}</Pill>
        )}
      </div>
      <p className="mt-2 text-sm text-ink-muted">{detail ?? "—"}</p>
    </div>
  );
}

function formatUptime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
