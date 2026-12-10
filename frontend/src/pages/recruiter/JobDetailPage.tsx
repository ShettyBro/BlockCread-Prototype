/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { recruiterApi, type Job, type EligibleCandidate, type CredentialRequestRow, type CircuitIdentifier } from "../../api/recruiter";
import { catalogApi, type CatalogItem } from "../../api/catalog";
import { ALL_CLAIM_KEYS, claimLabel, type ClaimKey } from "../../lib/claimCatalog";

const NAV = [{ label: "Job postings", to: "/recruiter" }];

const DEFAULT_CLAIMS: ClaimKey[] = ["STUDENT_NAME", "STUDENT_IDENTIFIER", "COURSE", "GRADUATION_YEAR"];

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [eligible, setEligible] = useState<EligibleCandidate[]>([]);
  const [requests, setRequests] = useState<CredentialRequestRow[]>([]);
  const [qualifications, setQualifications] = useState<CatalogItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [requesting, setRequesting] = useState<string | null>(null);
  const [purpose, setPurpose] = useState("Job application screening");
  const [requestClaims, setRequestClaims] = useState<Set<ClaimKey>>(new Set(DEFAULT_CLAIMS));
  const [allowZkp, setAllowZkp] = useState(true);
  const [pendingJobAction, setPendingJobAction] = useState<"publish" | "archive" | null>(null);

  function toggleRequestClaim(key: ClaimKey) {
    setRequestClaims((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function reload() {
    if (!id) return;
    recruiterApi.job(id).then(setJob).catch((err) => setError(isApiError(err) ? err.message : "Couldn't load this job."));
    recruiterApi.eligibility(id).then((r) => setEligible(r.items)).catch(() => {});
    // credentialRequests() returns every request across all of this recruiter's jobs.
    // Scope it to just this job so one job's page doesn't show another job's requests.
    recruiterApi.credentialRequests().then((all) => setRequests(all.filter((r) => r.job_id === id))).catch(() => {});
  }

  useEffect(reload, [id]);
  useEffect(() => {
    catalogApi.qualifications().then(setQualifications).catch(() => {});
  }, []);

  async function handlePublish() {
    setPendingJobAction(null);
    if (!id || !expiresAt) return;
    setBusy(true);
    try {
      await recruiterApi.publishJob(id, new Date(expiresAt).toISOString());
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't publish.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExtend() {
    if (!id || !expiresAt) return;
    setBusy(true);
    try {
      await recruiterApi.extendJob(id, new Date(expiresAt).toISOString());
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't extend this posting.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    setPendingJobAction(null);
    if (!id) return;
    setBusy(true);
    try {
      await recruiterApi.archiveJob(id);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't archive.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRefreshEligibility() {
    if (!id) return;
    setBusy(true);
    try {
      await recruiterApi.refreshEligibility(id);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't refresh eligibility.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestCredentials(studentId: string) {
    if (!id) return;
    if (requestClaims.size === 0) {
      setError("Choose at least one piece of information to request.");
      return;
    }
    setRequesting(studentId);
    try {
      await recruiterApi.createCredentialRequest(
        id,
        studentId,
        Array.from(requestClaims),
        allowZkp ? ["VC", "ZKP"] : ["VC"],
        purpose,
      );
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't send this request.");
    } finally {
      setRequesting(null);
    }
  }

  // Eligible-candidates is the only recruiter-facing endpoint that returns a
  // student's display name; credential_requests rows carry only student_id. Every
  // request on this page was sent to someone drawn from this same job's eligible
  // list, so resolving the name here needs no extra endpoint and no backend change.
  const studentNameById = new Map(eligible.map((c) => [c.studentId, c.studentName]));

  // requests is already ordered newest-first (ConsentService.listRecruiterCredentialRequests),
  // so the first match per student here is their latest request. Clicking "Request
  // details" previously gave no visible feedback at all once it finished -- the button
  // just reverted to its original label, so a successful send looked identical to
  // nothing having happened. That's what was producing repeated duplicate requests.
  const latestRequestByStudent = new Map<string, CredentialRequestRow>();
  for (const r of requests) {
    if (!latestRequestByStudent.has(r.student_id)) latestRequestByStudent.set(r.student_id, r);
  }

  if (!job) {
    return (
      <PortalLayout roleLabel="Recruiter" displayName={user?.displayName ?? ""} navItems={NAV} title="Job posting">
        {error ? <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p> : <p className="text-sm text-ink-faint">Loading…</p>}
      </PortalLayout>
    );
  }

  return (
    <PortalLayout roleLabel="Recruiter" displayName={user?.displayName ?? ""} navItems={NAV} title={job.title}>
      <div className="rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium" style={{ color: "var(--accent)" }}>{job.status}</span>
          <div className="flex flex-wrap items-center gap-2">
            {(job.status === "DRAFT" || job.status === "PUBLISHED" || job.status === "EXPIRED") && (
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="rounded-lg border bg-surface-raised px-2 py-1.5 text-xs"
                style={{ borderColor: "var(--border-strong)" }}
              />
            )}
            {job.status === "DRAFT" && (
              <Button size="sm" onClick={() => setPendingJobAction("publish")} disabled={busy || !expiresAt}>Publish</Button>
            )}
            {(job.status === "PUBLISHED" || job.status === "EXPIRED") && (
              <Button size="sm" variant="secondary" onClick={handleExtend} disabled={busy || !expiresAt}>Extend</Button>
            )}
            {job.status === "PUBLISHED" && (
              <Button size="sm" variant="ghost" onClick={() => setPendingJobAction("archive")} disabled={busy}>Archive</Button>
            )}
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-muted">{job.description}</p>
        {job.expires_at && <p className="mt-2 text-xs text-ink-faint">Expires {new Date(job.expires_at).toLocaleDateString()}</p>}
      </div>

      {error && <p className="mt-4 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <p className="font-display text-lg">Eligible candidates</p>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-[10px] text-ink-faint uppercase">
            Purpose shown to candidate
            <input
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. Job application screening"
              className="rounded-lg border bg-surface-raised px-3 py-1.5 text-xs normal-case outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <Button size="sm" variant="secondary" onClick={handleRefreshEligibility} disabled={busy}>Refresh</Button>
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-faint">
        This text is shown to a candidate when you request their details.
      </p>

      <div className="mt-3 rounded-2xl border p-4" style={{ borderColor: "var(--border)" }}>
        <p className="text-xs text-ink-muted">What to request from "Request details" below:</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {ALL_CLAIM_KEYS.map((key) => (
            <label
              key={key}
              className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]"
              style={{ borderColor: "var(--border-strong)" }}
            >
              <input type="checkbox" checked={requestClaims.has(key)} onChange={() => toggleRequestClaim(key)} />
              {claimLabel(key)}
            </label>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
          <input type="checkbox" checked={allowZkp} onChange={(e) => setAllowZkp(e.target.checked)} />
          Allow the candidate to prove eligibility (e.g. CGPA) without sharing the exact value
        </label>
      </div>

      <div className="mt-3 rounded-2xl border" style={{ borderColor: "var(--border)" }}>
        {eligible.length === 0 ? (
          <p className="p-4 text-sm text-ink-faint">No eligible candidates yet — refresh after publishing.</p>
        ) : (
          eligible.map((c) => {
            const existing = latestRequestByStudent.get(c.studentId);
            return (
              <div key={c.studentId} className="flex items-center justify-between border-b p-4 text-sm last:border-0" style={{ borderColor: "var(--border)" }}>
                <div>
                  <p>{c.studentName}</p>
                  <p className="text-xs text-ink-faint">{c.institutionName}</p>
                  {existing && (
                    <p className="mt-1 text-[11px] font-medium" style={{ color: STATUS_TONE[existing.status] }}>
                      Already requested — {existing.status.replace("_", " ")}
                    </p>
                  )}
                </div>
                <Button size="sm" variant="secondary" onClick={() => handleRequestCredentials(c.studentId)} disabled={requesting === c.studentId}>
                  {requesting === c.studentId ? "Sending…" : existing ? "Request again" : "Request details"}
                </Button>
              </div>
            );
          })
        )}
      </div>

      <p className="mt-6 font-display text-lg">Requests sent</p>
      <div className="mt-3 flex flex-col gap-3">
        {requests.length === 0 ? (
          <p className="rounded-2xl border p-4 text-sm text-ink-faint" style={{ borderColor: "var(--border)" }}>Nothing sent yet.</p>
        ) : (
          requests.map((r) => (
            <RequestRow
              key={r.id}
              request={r}
              qualifications={qualifications}
              onError={setError}
              studentName={studentNameById.get(r.student_id)}
            />
          ))
        )}
      </div>

      <ConfirmDialog
        request={
          pendingJobAction === "publish"
            ? {
                title: "Publish this job?",
                message: "Eligible candidates will be evaluated against its requirements and it becomes visible to every student.",
                confirmLabel: "Publish",
              }
            : pendingJobAction === "archive"
              ? {
                  title: "Archive this job?",
                  message: "Candidates will no longer be evaluated against this posting and it stops accepting new credential requests.",
                  confirmLabel: "Archive",
                  danger: true,
                }
              : null
        }
        busy={busy}
        onConfirm={() => {
          if (pendingJobAction === "publish") handlePublish();
          if (pendingJobAction === "archive") handleArchive();
        }}
        onCancel={() => setPendingJobAction(null)}
      />
    </PortalLayout>
  );
}

const STATUS_TONE: Record<CredentialRequestRow["status"], string> = {
  PENDING_STUDENT: "var(--ink-muted)",
  APPROVED: "var(--success)",
  REJECTED: "var(--danger)",
  EXPIRED: "var(--warning)",
};

type ZkpOutcome = { claim: string; circuitIdentifier: string; satisfied: boolean; error?: string };

// The decrypted payload is {claims: {KEY: value}, outputs: {vc?, zkp?: ZkpOutcome[]},
// deliveredAt}. A disclosed claim and a "prove only" claim are mutually exclusive per
// claim (ConsentService.approveCredentialRequest), so each requested field shows up in
// exactly one of the two sections below.
function ReceivedInfo({ payload }: { payload: Record<string, unknown> }) {
  const claims = (payload.claims && typeof payload.claims === "object" ? (payload.claims as Record<string, unknown>) : {}) ;
  const outputs = (payload.outputs && typeof payload.outputs === "object" ? (payload.outputs as Record<string, unknown>) : {});
  const zkp = Array.isArray(outputs.zkp) ? (outputs.zkp as ZkpOutcome[]) : [];
  const deliveredAt = typeof payload.deliveredAt === "string" ? payload.deliveredAt : null;

  return (
    <div className="mt-3 rounded-lg border p-3 text-xs" style={{ borderColor: "var(--border)" }}>
      {deliveredAt && <p className="text-ink-faint">Shared {new Date(deliveredAt).toLocaleString()}</p>}

      {Object.keys(claims).length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {Object.entries(claims).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-faint">{claimLabel(k)}</dt>
              <dd className="truncate text-ink-muted">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
            </div>
          ))}
        </dl>
      )}

      {zkp.length > 0 && (
        <div className="mt-3">
          <p className="text-ink-faint uppercase">Proved without disclosure</p>
          <ul className="mt-1 flex flex-col gap-1">
            {zkp.map((z, i) => (
              <li key={i} className="flex items-center justify-between gap-3">
                <span>{claimLabel(z.claim)}</span>
                <span style={{ color: z.satisfied ? "var(--success)" : "var(--danger)" }}>
                  {z.satisfied ? "Requirement met (ZKP verified)" : `Not proven${z.error ? ` — ${z.error}` : ""}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {Object.keys(claims).length === 0 && zkp.length === 0 && <p className="text-ink-faint">The student shared nothing for this request.</p>}
    </div>
  );
}

function RequestRow({
  request,
  qualifications,
  onError,
  studentName,
}: {
  request: CredentialRequestRow;
  qualifications: CatalogItem[];
  onError: (msg: string) => void;
  studentName?: string;
}) {
  const [receivedOpen, setReceivedOpen] = useState(false);
  const [received, setReceived] = useState<Record<string, unknown> | null>(null);
  const [loadingReceived, setLoadingReceived] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<string | null>(null);

  const [proofOpen, setProofOpen] = useState(false);
  const [circuit, setCircuit] = useState<CircuitIdentifier>("cgpa_at_least");
  const [proofForm, setProofForm] = useState({ threshold: "7.5", qualificationId: "", maxBacklogs: "0", minSemester: "1", minGradYear: "2026" });
  const [proving, setProving] = useState(false);
  const [proofResult, setProofResult] = useState<string | null>(null);

  const canReceive = !!request.delivered_payload_storage_object_id;
  const canProof = request.approved_proofs.includes("ZKP");

  async function handleViewReceived() {
    setReceivedOpen((v) => !v);
    if (received || loadingReceived) return;
    setLoadingReceived(true);
    try {
      const data = await recruiterApi.receivedInformation(request.id);
      setReceived(data);
    } catch (err) {
      onError(isApiError(err) ? err.message : "Couldn't load what was shared.");
    } finally {
      setLoadingReceived(false);
    }
  }

  async function handleVerify() {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const result = await recruiterApi.verifyCredentialRequest(request.id);
      setVerifyResult(result.status);
    } catch (err) {
      onError(isApiError(err) ? err.message : "Couldn't verify this certificate.");
    } finally {
      setVerifying(false);
    }
  }

  function buildStatement(): Record<string, unknown> {
    if (circuit === "cgpa_at_least") return { thresholdScaled: Math.round(Number(proofForm.threshold) * 10) };
    if (circuit === "qualification_match") return { qualificationId: proofForm.qualificationId };
    if (circuit === "backlogs_at_most") return { maximumBacklogs: Number(proofForm.maxBacklogs) };
    if (circuit === "semester_at_least") return { minimumSemester: Number(proofForm.minSemester) };
    return {
      qualificationId: proofForm.qualificationId,
      minimumCgpaScaled: Math.round(Number(proofForm.threshold) * 10),
      maximumBacklogs: Number(proofForm.maxBacklogs),
      minimumGraduationYear: Number(proofForm.minGradYear),
    };
  }

  async function handleRequestProof() {
    setProving(true);
    setProofResult(null);
    try {
      const result = await recruiterApi.requestProof(request.id, circuit, buildStatement());
      setProofResult(`Proof verified (${result.protocol}, ${result.curve})${result.cached ? " — cached" : ""}.`);
    } catch (err) {
      onError(isApiError(err) ? err.message : "Couldn't generate this proof — the statement may not hold.");
    } finally {
      setProving(false);
    }
  }

  return (
    <div className="rounded-2xl border p-4 text-sm" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-base">{studentName ?? "Unknown candidate"}</p>
          <p className="text-xs text-ink-muted">{request.purpose ?? "Credential request"}</p>
          <p className="mt-0.5 font-mono text-[11px] text-ink-faint">{request.id}</p>
        </div>
        <span
          className="rounded-full px-2.5 py-1 text-[11px] font-medium"
          style={{ color: STATUS_TONE[request.status], background: "var(--surface-raised)", border: `1px solid ${STATUS_TONE[request.status]}` }}
        >
          {request.status.replace("_", " ")}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={handleVerify} disabled={verifying}>
          {verifying ? "Verifying…" : "Verify certificate"}
        </Button>
        {canReceive && (
          <Button size="sm" variant="secondary" onClick={handleViewReceived} disabled={loadingReceived}>
            {loadingReceived ? "Loading…" : receivedOpen ? "Hide received info" : "View received info"}
          </Button>
        )}
        {canProof && (
          <Button size="sm" variant="secondary" onClick={() => setProofOpen((v) => !v)}>
            {proofOpen ? "Hide proof request" : "Request a proof"}
          </Button>
        )}
      </div>

      {verifyResult && (
        <p className="mt-2 text-xs" style={{ color: verifyResult === "VALID" ? "var(--success)" : "var(--danger)" }}>
          Verification result: {verifyResult}
        </p>
      )}

      {receivedOpen && received && <ReceivedInfo payload={received} />}

      {proofOpen && (
        <div className="mt-3 rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            What to prove
            <select
              value={circuit}
              onChange={(e) => setCircuit(e.target.value as CircuitIdentifier)}
              className="rounded-lg border bg-surface-raised px-2 py-1.5 text-xs"
              style={{ borderColor: "var(--border-strong)" }}
            >
              <option value="cgpa_at_least">CGPA at least</option>
              <option value="qualification_match">Domain matches</option>
              <option value="backlogs_at_most">Backlogs at most</option>
              <option value="semester_at_least">Semester at least</option>
              <option value="academic_eligibility">Combined academic eligibility</option>
            </select>
          </label>

          <div className="mt-2 flex flex-wrap gap-2">
            {(circuit === "cgpa_at_least" || circuit === "academic_eligibility") && (
              <NumField label="Minimum CGPA" value={proofForm.threshold} onChange={(v) => setProofForm({ ...proofForm, threshold: v })} step="0.1" />
            )}
            {(circuit === "qualification_match" || circuit === "academic_eligibility") && (
              <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
                Domain
                <select
                  value={proofForm.qualificationId}
                  onChange={(e) => setProofForm({ ...proofForm, qualificationId: e.target.value })}
                  className="rounded-lg border bg-surface-raised px-2 py-1.5 text-xs"
                  style={{ borderColor: "var(--border-strong)" }}
                >
                  <option value="">Select…</option>
                  {qualifications.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
                </select>
              </label>
            )}
            {(circuit === "backlogs_at_most" || circuit === "academic_eligibility") && (
              <NumField label="Maximum backlogs" value={proofForm.maxBacklogs} onChange={(v) => setProofForm({ ...proofForm, maxBacklogs: v })} />
            )}
            {circuit === "semester_at_least" && (
              <NumField label="Minimum semester" value={proofForm.minSemester} onChange={(v) => setProofForm({ ...proofForm, minSemester: v })} />
            )}
            {circuit === "academic_eligibility" && (
              <NumField label="Minimum graduation year" value={proofForm.minGradYear} onChange={(v) => setProofForm({ ...proofForm, minGradYear: v })} />
            )}
          </div>

          <Button size="sm" className="mt-3" onClick={handleRequestProof} disabled={proving}>
            {proving ? "Generating proof…" : "Generate and verify proof"}
          </Button>
          {proofResult && <p className="mt-2 text-xs" style={{ color: "var(--success)" }}>{proofResult}</p>}
        </div>
      )}
    </div>
  );
}

function NumField({ label, value, onChange, step }: { label: string; value: string; onChange: (v: string) => void; step?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
      {label}
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-32 rounded-lg border bg-surface-raised px-2 py-1.5 text-xs outline-none"
        style={{ borderColor: "var(--border-strong)" }}
      />
    </label>
  );
}
