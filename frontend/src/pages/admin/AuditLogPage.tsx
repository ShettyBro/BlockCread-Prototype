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
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi, type AuditLogEntry } from "../../api/admin";
import { ADMIN_NAV } from "./nav";

export default function AuditLogPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    setError(null);
    adminApi.auditLog(100).then(setItems).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load the audit log."));
  }
  useEffect(reload, []);

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Audit log">
      <div className="flex items-center justify-between">
        <p className="text-sm text-ink-muted">Most recent 100 entries</p>
        <Button size="sm" variant="secondary" onClick={reload}>Refresh</Button>
      </div>
      {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="mt-4 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead>
            <tr className="border-b text-ink-faint" style={{ borderColor: "var(--border)" }}>
              <th className="p-3 font-medium">When</th>
              <th className="p-3 font-medium">Actor</th>
              <th className="p-3 font-medium">Action</th>
              <th className="p-3 font-medium">Entity</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={4} className="p-4 text-ink-faint">No audit log entries yet.</td></tr>
            )}
            {items.map((e) => (
              <tr key={e.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                <td className="p-3 whitespace-nowrap text-ink-muted">{new Date(e.createdAt).toLocaleString()}</td>
                <td className="p-3">
                  <p className="font-mono">{e.actorLoginId ?? e.actorType}</p>
                  {e.actorDisplayName && <p className="text-ink-faint">{e.actorDisplayName}</p>}
                </td>
                <td className="p-3 font-mono">{e.action}</td>
                <td className="p-3 text-ink-muted">{e.entityType}{e.entityId ? ` · ${e.entityId.slice(0, 8)}…` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalLayout>
  );
}
