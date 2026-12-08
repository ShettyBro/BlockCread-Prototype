/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type StudentRow, type Template, type CertificateListItem, type CertificateType } from "../../api/institution";
import { getInstitutionNav } from "./nav";

type JobStatus = { status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED"; current_stage: string | null; error_message: string | null };

// Real, frozen revocation_reason_code enum, checked directly against the schema, never invented.
const REASON_CODES = [
  "ACADEMIC_RECORD_CORRECTION",
  "NAME_CORRECTION",
  "STUDENT_IDENTIFIER_CORRECTION",
  "COURSE_CORRECTION",
  "SEMESTER_CORRECTION",
  "CGPA_OR_MARKS_CORRECTION",
  "GRADUATION_YEAR_CORRECTION",
  "INSTITUTION_ERROR",
  "DUPLICATE_CERTIFICATE",
  "FRAUDULENT_ISSUANCE",
  "ADMINISTRATIVE_REVOCATION",
  "OTHER",
] as const;

export default function IssuePage() {
  const { user } = useAuth();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [studentId, setStudentId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [certificateTypeId, setCertificateTypeId] = useState("");
  const [certificateTypes, setCertificateTypes] = useState<CertificateType[]>([]);
  const [preview, setPreview] = useState<{ warnings?: string[]; imageBase64?: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [certificateId, setCertificateId] = useState<string | null>(null);
  const [certificateDbId, setCertificateDbId] = useState<string | null>(null);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [revokeId, setRevokeId] = useState("");
  const [certQuery, setCertQuery] = useState("");
  const [certResults, setCertResults] = useState<CertificateListItem[]>([]);
  const [searchingCert, setSearchingCert] = useState(false);
  const [reasonCode, setReasonCode] = useState<(typeof REASON_CODES)[number]>("ADMINISTRATIVE_REVOCATION");
  const [reasonText, setReasonText] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<"issue" | "revoke" | null>(null);

  useEffect(() => {
    institutionApi.students().then(setStudents).catch(() => {});
    institutionApi.templates().then((all) => setTemplates(all.filter((t) => t.status === "ACTIVE"))).catch(() => {});
    institutionApi.certificateTypes().then((all) => setCertificateTypes(all.filter((t) => t.status === "ACTIVE"))).catch(() => {});
  }, []);

  useEffect(() => {
    if (!certQuery.trim()) {
      setCertResults([]);
      return;
    }
    setSearchingCert(true);
    const timeout = window.setTimeout(() => {
      institutionApi
        .certificates({ q: certQuery.trim() })
        .then(setCertResults)
        .catch(() => setCertResults([]))
        .finally(() => setSearchingCert(false));
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [certQuery]);

  async function handlePreview() {
    setError(null);
    setPreview(null);
    if (!studentId || !templateId) {
      setError("Choose a student and enter a design ID.");
      return;
    }
    setPreviewing(true);
    try {
      const result = await institutionApi.previewCertificate(studentId, templateId);
      setPreview({ warnings: result.warnings, imageBase64: result.previewImageBase64 });
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't build a preview — check the design ID.");
    } finally {
      setPreviewing(false);
    }
  }

  async function handleIssue() {
    setError(null);
    setIssuing(true);
    setJob(null);
    setCertificateId(null);
    setCertificateDbId(null);
    setDownloadError(null);
    setPollError(null);
    setShowIssueModal(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const result = await institutionApi.issueCertificate(
        { studentId, templateId, certificateTypeId: certificateTypeId || undefined },
        idempotencyKey,
      );
      setCertificateId(result.certificate.certificate_id);
      setCertificateDbId(result.certificate.id);
      pollJob(result.job.id);
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't issue this certificate.");
      setShowIssueModal(false);
      setIssuing(false);
    }
  }

  async function handleDownload() {
    if (!certificateDbId || !certificateId) return;
    setDownloadError(null);
    setDownloadLoading(true);
    try {
      const blob = await institutionApi.downloadCertificatePdf(certificateDbId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${certificateId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(isApiError(err) ? err.message : "Couldn't download the certificate PDF.");
    } finally {
      setDownloadLoading(false);
    }
  }

  function openRevokeConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!revokeId.trim() || !reasonText.trim()) return;
    setPendingAction("revoke");
  }

  async function handleRevoke() {
    setRevokeError(null);
    setRevoked(false);
    setRevoking(true);
    setShowRevokeModal(true);
    try {
      await institutionApi.revokeCertificate(revokeId.trim(), reasonCode, reasonText.trim());
      setRevoked(true);
    } catch (err) {
      setRevokeError(isApiError(err) ? err.message : "Couldn't revoke this certificate.");
    } finally {
      setRevoking(false);
    }
  }

  // Capped at 90 attempts (3 minutes at 2s intervals) and surfaces a poll failure instead
  // of going quiet, since the close button only appears once job.status reaches COMPLETED/FAILED.
  function pollJob(jobId: string) {
    let attempts = 0;
    const interval = setInterval(async () => {
      attempts += 1;
      try {
        const status = await institutionApi.getJob(jobId);
        setJob(status);
        if (status.status === "COMPLETED" || status.status === "FAILED") {
          clearInterval(interval);
          setIssuing(false);
        } else if (attempts >= 90) {
          clearInterval(interval);
          setIssuing(false);
          setPollError("This is taking longer than expected. Check Background jobs for the latest status.");
        }
      } catch (err) {
        clearInterval(interval);
        setIssuing(false);
        setPollError(isApiError(err) ? err.message : "Lost track of this job's status.");
      }
    }, 2000);
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Issue a certificate">
      <div className="max-w-lg rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Student
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <option value="">Select a student…</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {[s.first_name, s.last_name].filter(Boolean).join(" ")} · {s.student_identifier}
              </option>
            ))}
          </select>
        </label>

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
          Certificate design
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <option value="">Select a design…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          {templates.length === 0 && (
            <span className="text-ink-faint">No active designs yet — activate one under Certificate designs first.</span>
          )}
        </label>

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
          Certificate type (optional)
          <select
            value={certificateTypeId}
            onChange={(e) => setCertificateTypeId(e.target.value)}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <option value="">None</option>
            {certificateTypes.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>

        {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

        <div className="mt-5 flex gap-3">
          <Button size="sm" variant="secondary" onClick={handlePreview} disabled={previewing}>
            {previewing ? "Building preview…" : "Preview"}
          </Button>
          {preview && (
            <Button size="sm" onClick={() => setPendingAction("issue")} disabled={issuing}>
              {issuing ? "Issuing…" : "Confirm and issue"}
            </Button>
          )}
        </div>

        {preview && (
          <div className="mt-4">
            {preview.imageBase64 && (
              <img
                src={`data:image/webp;base64,${preview.imageBase64}`}
                alt="Certificate preview"
                className="w-full rounded-xl border shadow-2xl"
                style={{ borderColor: "var(--border-strong)" }}
              />
            )}
            <div className="mt-3 rounded-lg border p-3 text-xs" style={{ borderColor: "var(--border)" }}>
              {preview.warnings && preview.warnings.length > 0 ? (
                <>
                  <p style={{ color: "var(--warning)" }}>This design has some warnings:</p>
                  <ul className="mt-1 list-disc pl-4 text-ink-muted">
                    {preview.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </>
              ) : (
                <p style={{ color: "var(--success)" }}>Looks good — ready to issue.</p>
              )}
            </div>
          </div>
        )}

      </div>

      <form
        onSubmit={openRevokeConfirm}
        className="mt-6 max-w-lg rounded-2xl border p-6"
        style={{ borderColor: "var(--border)", background: "var(--surface)" }}
      >
        <p className="font-display text-lg">Revoke a certificate</p>
        <p className="mt-1 text-xs text-ink-faint">
          Permanent — there's no way to undo a revocation once it's confirmed.
        </p>

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
          Find a certificate (by student name, student ID, or certificate ID)
          <input
            value={certQuery}
            onChange={(e) => setCertQuery(e.target.value)}
            placeholder="e.g. Jane Doe"
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </label>
        {searchingCert && <p className="mt-1 text-xs text-ink-faint">Searching…</p>}
        {certResults.length > 0 && (
          <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
            {certResults.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setRevokeId(c.certificateId);
                  setCertQuery("");
                  setCertResults([]);
                }}
                className="flex w-full items-center justify-between border-b px-3 py-2 text-left text-xs last:border-0 hover:brightness-110"
                style={{ borderColor: "var(--border)" }}
              >
                <span>{c.studentName} · {c.studentIdentifier}</span>
                <span className="font-mono text-ink-faint">{c.certificateId} · {c.status}</span>
              </button>
            ))}
          </div>
        )}

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
          Certificate ID
          <input
            value={revokeId}
            onChange={(e) => setRevokeId(e.target.value)}
            placeholder="e.g. wUAoBQzSpR"
            className="rounded-lg border bg-surface-raised px-3 py-2 font-mono text-xs outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </label>

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
          Reason
          <select
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value as (typeof REASON_CODES)[number])}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            {REASON_CODES.map((r) => (
              <option key={r} value={r}>{r.replaceAll("_", " ").toLowerCase()}</option>
            ))}
          </select>
        </label>

        <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
          Notes
          <textarea
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            rows={2}
            required
            placeholder="Explain why this certificate is being revoked…"
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </label>

        <Button
          type="submit"
          size="sm"
          variant="secondary"
          className="mt-4"
          disabled={revoking || !revokeId.trim() || !reasonText.trim()}
        >
          {revoking ? "Revoking…" : "Revoke certificate"}
        </Button>
      </form>

      <AnimatePresence>
        {showIssueModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowIssueModal(false)}
          >
            <div className="absolute inset-0" style={{ background: "rgba(2,4,10,0.7)", backdropFilter: "blur(6px)" }} />

            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="relative w-full max-w-sm rounded-2xl border p-7 text-center"
              style={
                job?.status === "COMPLETED"
                  ? { borderColor: "var(--gold)", background: "var(--surface)", boxShadow: "0 0 48px 6px color-mix(in srgb, var(--gold) 40%, transparent)" }
                  : { borderColor: "var(--border)", background: "var(--surface)" }
              }
            >
              {(!job || job.status === "QUEUED" || job.status === "RUNNING") && !pollError && (
                <>
                  <div
                    className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                    style={{ borderColor: "var(--accent)", borderTopColor: "transparent" }}
                  />
                  <p className="font-display mt-4 text-lg">Issuing certificate…</p>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    {job?.current_stage ? job.current_stage.replaceAll("_", " ").toLowerCase() : "Getting started…"}
                  </p>
                  <button onClick={() => setShowIssueModal(false)} className="mt-5 text-xs underline text-ink-faint">
                    Close (keeps running in the background)
                  </button>
                </>
              )}

              {pollError && (
                <>
                  <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl"
                    style={{ background: "color-mix(in srgb, var(--warning) 18%, transparent)", color: "var(--warning)" }}
                  >
                    !
                  </div>
                  <p className="font-display mt-4 text-lg" style={{ color: "var(--warning)" }}>Couldn't confirm status</p>
                  <p className="mt-2 text-xs text-ink-muted">{pollError}</p>
                  <Button size="sm" variant="secondary" className="mt-5" onClick={() => setShowIssueModal(false)}>
                    Close
                  </Button>
                </>
              )}

              {job?.status === "COMPLETED" && (
                <>
                  <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl"
                    style={{ background: "color-mix(in srgb, var(--gold) 18%, transparent)", color: "var(--gold)" }}
                  >
                    ✓
                  </div>
                  <p className="font-display mt-4 text-lg" style={{ color: "var(--gold)" }}>Certificate issued</p>
                  {certificateId && <p className="mt-2 font-mono text-sm">{certificateId}</p>}

                  {downloadError && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{downloadError}</p>}

                  <div className="mt-5 flex flex-col gap-2">
                    <Button size="sm" onClick={handleDownload} disabled={downloadLoading}>
                      {downloadLoading ? "Downloading…" : "Download certificate"}
                    </Button>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => {
                          if (certificateId) setRevokeId(certificateId);
                          setShowIssueModal(false);
                        }}
                      >
                        Revoke it
                      </Button>
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => setShowIssueModal(false)}>
                        Close
                      </Button>
                    </div>
                  </div>
                </>
              )}

              {job?.status === "FAILED" && (
                <>
                  <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl"
                    style={{ background: "color-mix(in srgb, var(--danger) 18%, transparent)", color: "var(--danger)" }}
                  >
                    ✕
                  </div>
                  <p className="font-display mt-4 text-lg" style={{ color: "var(--danger)" }}>Issuance failed</p>
                  <p className="mt-2 text-xs text-ink-muted">{job.error_message ?? "Something went wrong."}</p>
                  <Button size="sm" variant="secondary" className="mt-5" onClick={() => setShowIssueModal(false)}>
                    Close
                  </Button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showRevokeModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!revoking) setShowRevokeModal(false);
            }}
          >
            <div className="absolute inset-0" style={{ background: "rgba(2,4,10,0.7)", backdropFilter: "blur(6px)" }} />

            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="relative w-full max-w-sm rounded-2xl border p-7 text-center"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              {revoking && (
                <>
                  <div
                    className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                    style={{ borderColor: "var(--danger)", borderTopColor: "transparent" }}
                  />
                  <p className="font-display mt-4 text-lg">Revoking certificate…</p>
                </>
              )}

              {!revoking && revoked && (
                <>
                  <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl"
                    style={{ background: "color-mix(in srgb, var(--success) 18%, transparent)", color: "var(--success)" }}
                  >
                    ✓
                  </div>
                  <p className="font-display mt-4 text-lg" style={{ color: "var(--success)" }}>Certificate revoked</p>
                  <p className="mt-2 text-xs text-ink-muted">This is permanent — the certificate can no longer be verified as valid.</p>
                  <Button size="sm" variant="secondary" className="mt-5" onClick={() => setShowRevokeModal(false)}>
                    Close
                  </Button>
                </>
              )}

              {!revoking && revokeError && (
                <>
                  <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl"
                    style={{ background: "color-mix(in srgb, var(--danger) 18%, transparent)", color: "var(--danger)" }}
                  >
                    ✕
                  </div>
                  <p className="font-display mt-4 text-lg" style={{ color: "var(--danger)" }}>Revocation failed</p>
                  <p className="mt-2 text-xs text-ink-muted">{revokeError}</p>
                  <Button size="sm" variant="secondary" className="mt-5" onClick={() => setShowRevokeModal(false)}>
                    Close
                  </Button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        request={
          pendingAction === "issue"
            ? {
                title: "Issue this certificate?",
                message:
                  "This creates an actual, blockchain-anchored credential for this student. Once issued, it can't be edited directly — only revoked and reissued if a correction is ever needed.",
                confirmLabel: "Confirm & issue",
              }
            : pendingAction === "revoke"
              ? {
                  title: "Revoke this certificate?",
                  message: "This certificate will no longer be considered valid for future verification. This can't be undone.",
                  confirmLabel: "Revoke certificate",
                  danger: true,
                }
              : null
        }
        busy={pendingAction === "issue" ? issuing : revoking}
        onConfirm={() => {
          const action = pendingAction;
          setPendingAction(null);
          if (action === "issue") handleIssue();
          if (action === "revoke") handleRevoke();
        }}
        onCancel={() => setPendingAction(null)}
      />
    </PortalLayout>
  );
}
