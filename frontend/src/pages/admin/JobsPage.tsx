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
import { adminApi, type AdminJob } from "../../api/admin";
import { ADMIN_NAV } from "./nav";

export default function JobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reload() {
    setError(null);
    adminApi.jobs().then(setJobs).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load jobs."));
  }
  useEffect(reload, []);

  async function handleRetryJob(id: string) {
    setRetrying(id);
    try {
      await adminApi.retryJob(id);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't retry this job.");
    } finally {
      setRetrying(null);
    }
  }

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Background jobs">
      <div className="flex items-center justify-between">
        <p className="text-sm text-ink-muted">{jobs.length} job{jobs.length === 1 ? "" : "s"}</p>
        <Button size="sm" variant="secondary" onClick={reload}>Refresh</Button>
      </div>
      {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="mt-4 rounded-2xl border" style={{ borderColor: "var(--border)" }}>
        {jobs.length === 0 ? (
          <p className="p-4 text-sm text-ink-faint">No background jobs to show.</p>
        ) : (
          jobs.map((j) => (
            <div key={j.id} className="flex items-center justify-between gap-3 border-b p-4 text-xs last:border-0" style={{ borderColor: "var(--border)" }}>
              <div className="min-w-0">
                <p className="truncate font-mono">{j.job_type} · {j.id}</p>
                {j.error_message && <p className="mt-1 text-[11px]" style={{ color: "var(--danger)" }}>{j.error_message}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-ink-muted">{j.status}</span>
                {j.status === "FAILED" && (
                  <Button size="sm" variant="secondary" onClick={() => handleRetryJob(j.id)} disabled={retrying === j.id}>
                    {retrying === j.id ? "Retrying…" : "Retry"}
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </PortalLayout>
  );
}
