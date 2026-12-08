/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { studentApi, type StudentJob } from "../../api/student";
import { STUDENT_NAV } from "./nav";

const ELIGIBILITY_BADGE: Record<StudentJob["eligibility"], { symbol: string; color: string; label: string }> = {
  ELIGIBLE: { symbol: "✓", color: "var(--success)", label: "Eligible" },
  NOT_ELIGIBLE: { symbol: "✕", color: "var(--danger)", label: "Not eligible" },
  UNKNOWN: { symbol: "?", color: "var(--ink-faint)", label: "Not yet evaluated" },
};

export default function JobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<StudentJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNoLinkFor, setShowNoLinkFor] = useState<string | null>(null);

  useEffect(() => {
    studentApi
      .jobs()
      .then(setJobs)
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load jobs."))
      .finally(() => setLoading(false));
  }, []);

  function handleApply(job: StudentJob) {
    // Opening the recruiter's URL is not the same as BlockCred confirming an
    // application was submitted. There's no such confirmation to show, so this stays a
    // plain external link, never a fabricated "Application submitted" message.
    if (job.applicationUrl) {
      window.open(job.applicationUrl, "_blank", "noopener,noreferrer");
    } else {
      setShowNoLinkFor(job.id);
    }
  }

  return (
    <PortalLayout roleLabel="Student" displayName={user?.displayName ?? ""} navItems={STUDENT_NAV} title="Jobs">
      <p className="text-sm text-ink-muted">Open opportunities from every recruiter on BlockCred, regardless of your domain.</p>
      {error && <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>{error}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-ink-faint">Loading…</p>
      ) : jobs.length === 0 ? (
        <p className="mt-6 text-sm text-ink-faint">No jobs are currently open.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          {jobs.map((job) => {
            const badge = ELIGIBILITY_BADGE[job.eligibility];
            return (
              <div key={job.id} className="rounded-2xl border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-lg">{job.title}</p>
                    <p className="text-xs text-ink-faint">
                      {job.organizationName}
                      {job.publishedAt && ` · Posted ${new Date(job.publishedAt).toLocaleDateString()}`}
                      {job.expiresAt && ` · Closes ${new Date(job.expiresAt).toLocaleDateString()}`}
                    </p>
                  </div>
                  <span
                    className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium"
                    style={{ borderColor: badge.color, color: badge.color }}
                  >
                    {badge.symbol} {badge.label}
                  </span>
                </div>
                {job.description && <p className="mt-3 text-sm text-ink-muted">{job.description}</p>}
                <button
                  onClick={() => handleApply(job)}
                  className="mt-4 rounded-lg px-4 py-2 text-xs font-medium text-black"
                  style={{ background: "var(--accent)" }}
                >
                  Apply
                </button>
              </div>
            );
          })}
        </div>
      )}

      {showNoLinkFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: "color-mix(in srgb, black 60%, transparent)" }}
          onClick={() => setShowNoLinkFor(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm rounded-2xl border p-6 text-center"
            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
          >
            <p className="text-sm">The recruiter hasn't provided an application link for this job.</p>
            <button
              onClick={() => setShowNoLinkFor(null)}
              className="mt-4 rounded-lg border px-4 py-2 text-xs"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
