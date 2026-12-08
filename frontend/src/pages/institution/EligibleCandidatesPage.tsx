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
import { recruiterApi, type Job, type EligibleCandidate } from "../../api/recruiter";
import { getInstitutionNav } from "./nav";

// Scoped to the Placement Officer's own institution automatically by the backend, using
// the same job/eligibility endpoints recruiters use, so this page sends no institution filter.
export default function EligibleCandidatesPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [candidates, setCandidates] = useState<EligibleCandidate[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    recruiterApi
      .jobs()
      .then((r) => setJobs(r.items))
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load recruiter jobs."))
      .finally(() => setLoadingJobs(false));
  }, []);

  useEffect(() => {
    if (!selectedJobId) {
      setCandidates([]);
      return;
    }
    setLoadingCandidates(true);
    setError(null);
    recruiterApi
      .eligibility(selectedJobId)
      .then((r) => setCandidates(r.items))
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load eligible candidates."))
      .finally(() => setLoadingCandidates(false));
  }, [selectedJobId]);

  return (
    <PortalLayout
      roleLabel="Institution"
      displayName={user?.displayName ?? ""}
      navItems={getInstitutionNav(user?.role)}
      title="Eligible candidates"
    >
      <p className="text-sm text-ink-muted">
        Jobs currently open across recruiters, and which of your institution's students are eligible for each one.
      </p>

      {error && <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="mt-5 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Job posting
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <option value="">{loadingJobs ? "Loading…" : "Select a job…"}</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </select>
          {!loadingJobs && jobs.length === 0 && (
            <span className="text-ink-faint">No jobs are currently open for eligibility.</span>
          )}
        </label>
      </div>

      {selectedJobId && (
        <div className="mt-5 rounded-2xl border" style={{ borderColor: "var(--border)" }}>
          {loadingCandidates ? (
            <p className="p-4 text-sm text-ink-faint">Checking eligibility…</p>
          ) : candidates.length === 0 ? (
            <p className="p-4 text-sm text-ink-faint">No eligible students from your institution for this job yet.</p>
          ) : (
            candidates.map((c) => (
              <div key={c.studentId} className="border-b p-4 text-sm last:border-0" style={{ borderColor: "var(--border)" }}>
                <p>{c.studentName}</p>
                {(c.courseName || c.currentSemester != null) && (
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {c.courseName}
                    {c.courseName && c.currentSemester != null && " · "}
                    {c.currentSemester != null && `Semester ${c.currentSemester}`}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </PortalLayout>
  );
}
