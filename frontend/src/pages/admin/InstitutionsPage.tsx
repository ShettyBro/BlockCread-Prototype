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
import { adminApi, type AdminInstitution, type TenantStatus } from "../../api/admin";
import { ADMIN_NAV } from "./nav";
import { statusTone, TenantActions } from "./shared";

export default function InstitutionsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<AdminInstitution[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{ id: string; loginId: string; tempPassword: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    setError(null);
    adminApi.institutions().then(setItems).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load institutions."));
  }
  useEffect(reload, []);

  async function changeStatus(id: string, status: TenantStatus) {
    setBusyId(id);
    setError(null);
    try {
      await adminApi.setInstitutionStatus(id, status);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't change this institution's status.");
    } finally {
      setBusyId(null);
    }
  }

  async function resetPassword(inst: AdminInstitution) {
    if (!inst.adminUserId) return;
    setBusyId(inst.id);
    setError(null);
    try {
      const result = await adminApi.resetUserPassword(inst.adminUserId);
      setResetResult({ id: inst.id, ...result });
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't reset this password.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Institutions">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg">{items.length} institution{items.length === 1 ? "" : "s"}</p>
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
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead>
            <tr className="border-b text-ink-faint" style={{ borderColor: "var(--border)" }}>
              <th className="p-3 font-medium">Institution</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Admin login</th>
              <th className="p-3 font-medium">Last login</th>
              <th className="p-3 font-medium">Students</th>
              <th className="p-3 font-medium">Certs issued</th>
              <th className="p-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={7} className="p-4 text-ink-faint">No institutions yet.</td></tr>
            )}
            {items.map((inst) => (
              <tr key={inst.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                <td className="p-3">
                  <p className="font-medium text-ink">{inst.name}</p>
                  <p className="text-ink-faint">{inst.slug}</p>
                </td>
                <td className="p-3"><Pill tone={statusTone(inst.status)}>{inst.status}</Pill></td>
                <td className="p-3 font-mono">{inst.adminLoginId ?? "—"}</td>
                <td className="p-3 text-ink-muted">{inst.adminLastLoginAt ? new Date(inst.adminLastLoginAt).toLocaleString() : "Never"}</td>
                <td className="p-3">{inst.studentCount}</td>
                <td className="p-3">{inst.certificatesIssued}</td>
                <td className="p-3">
                  <TenantActions
                    status={inst.status}
                    busy={busyId === inst.id}
                    onStatus={(s) => changeStatus(inst.id, s)}
                    onResetPassword={inst.adminUserId ? () => resetPassword(inst) : undefined}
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
