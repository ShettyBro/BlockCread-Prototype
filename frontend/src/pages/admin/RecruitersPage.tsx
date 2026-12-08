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
import { Pill } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi, type AdminRecruiter, type TenantStatus } from "../../api/admin";
import { ADMIN_NAV } from "./nav";
import { statusTone, TenantActions } from "./shared";

export default function RecruitersPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<AdminRecruiter[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{ id: string; loginId: string; tempPassword: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    setError(null);
    adminApi.recruiters().then(setItems).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load recruiters."));
  }
  useEffect(reload, []);

  async function changeStatus(id: string, status: TenantStatus) {
    setBusyId(id);
    setError(null);
    try {
      await adminApi.setRecruiterStatus(id, status);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't change this recruiter's status.");
    } finally {
      setBusyId(null);
    }
  }

  async function resetPassword(rec: AdminRecruiter) {
    if (!rec.hrUserId) return;
    setBusyId(rec.id);
    setError(null);
    try {
      const result = await adminApi.resetUserPassword(rec.hrUserId);
      setResetResult({ id: rec.id, ...result });
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't reset this password.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Recruiters">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg">{items.length} recruiter{items.length === 1 ? "" : "s"}</p>
        <Button size="sm" variant="secondary" onClick={reload}>Refresh</Button>
      </div>
      {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      {resetResult && (
        <div className="mt-4 rounded-2xl border p-5 text-sm" style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}>
          <p className="font-semibold" style={{ color: "var(--gold)" }}>Password reset — save this now, it won't be shown again</p>
          <p className="mt-2 font-mono text-xs">Login ID: {resetResult.loginId}</p>
          <p className="font-mono text-xs">Temporary password: {resetResult.tempPassword}</p>
          <button onClick={() => setResetResult(null)} className="mt-3 text-xs underline">Dismiss</button>
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead>
            <tr className="border-b text-ink-faint" style={{ borderColor: "var(--border)" }}>
              <th className="p-3 font-medium">Organization</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">HR login</th>
              <th className="p-3 font-medium">Last login</th>
              <th className="p-3 font-medium">Jobs posted</th>
              <th className="p-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={6} className="p-4 text-ink-faint">No recruiters yet.</td></tr>
            )}
            {items.map((rec) => (
              <tr key={rec.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                <td className="p-3 font-medium text-ink">{rec.organizationName}</td>
                <td className="p-3"><Pill tone={statusTone(rec.status)}>{rec.status}</Pill></td>
                <td className="p-3 font-mono">{rec.hrLoginId ?? "—"}</td>
                <td className="p-3 text-ink-muted">{rec.hrLastLoginAt ? new Date(rec.hrLastLoginAt).toLocaleString() : "Never"}</td>
                <td className="p-3">{rec.jobCount}</td>
                <td className="p-3">
                  <TenantActions
                    status={rec.status}
                    busy={busyId === rec.id}
                    onStatus={(s) => changeStatus(rec.id, s)}
                    onResetPassword={rec.hrUserId ? () => resetPassword(rec) : undefined}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalLayout>
  );
}
