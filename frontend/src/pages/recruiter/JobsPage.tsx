/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { recruiterApi, type Job } from "../../api/recruiter";

const NAV = [
  { label: "Job postings", to: "/recruiter" },
];

const STATUS_COLOR: Record<Job["status"], string> = {
  DRAFT: "var(--ink-muted)",
  PUBLISHED: "var(--success)",
  EXPIRED: "var(--warning)",
  ARCHIVED: "var(--ink-faint)",
};

export default function JobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    recruiterApi
      .jobs()
      .then((r) => setJobs(r.items))
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load job postings."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <PortalLayout roleLabel="Recruiter" displayName={user?.displayName ?? ""} navItems={NAV} title="Job postings">
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-ink-muted">{jobs.length} posting{jobs.length === 1 ? "" : "s"}</p>
        <Link to="/recruiter/jobs/new">
          <Button size="sm">New job posting</Button>
        </Link>
      </div>

      {error && <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p>}
      {loading ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : jobs.length === 0 ? (
        <p className="text-sm text-ink-faint">No job postings yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {jobs.map((job) => (
            <Link
              key={job.id}
              to={`/recruiter/jobs/${job.id}`}
              className="flex items-center justify-between rounded-2xl border p-5 transition hover:brightness-105"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <div>
                <p className="font-display text-base">{job.title}</p>
                <p className="mt-1 text-xs text-ink-faint">
                  {job.expires_at ? `Expires ${new Date(job.expires_at).toLocaleDateString()}` : "No expiry set"}
                </p>
              </div>
              <span className="text-xs font-medium" style={{ color: STATUS_COLOR[job.status] }}>{job.status}</span>
            </Link>
          ))}
        </div>
      )}
    </PortalLayout>
  );
}
