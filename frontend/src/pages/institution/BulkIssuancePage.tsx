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
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type StudentRow, type Template } from "../../api/institution";
import { catalogApi, type CatalogItem } from "../../api/catalog";
import { getInstitutionNav } from "./nav";

type Mode = "select" | "filter";
type JobStatus = { status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED"; current_stage: string | null; error_message: string | null };

export default function BulkIssuancePage() {
  const { user } = useAuth();
  const [templateId, setTemplateId] = useState("");
  const [mode, setMode] = useState<Mode>("select");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [qualifications, setQualifications] = useState<CatalogItem[]>([]);
  const [filters, setFilters] = useState({ qualificationId: "", graduationYear: "" });
  const [preview, setPreview] = useState<{
    totalSelected: number;
    validCount: number;
    invalidCount: number;
    students: { id: string; name: string; studentIdentifier: string; ready: boolean }[];
    sampleStudent: { id: string; name: string; studentIdentifier: string } | null;
    sampleImageBase64?: string;
    warnings?: string[];
  } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [confirmingCreate, setConfirmingCreate] = useState(false);

  useEffect(() => {
    institutionApi.students().then(setStudents).catch(() => {});
    catalogApi.qualifications().then(setQualifications).catch(() => {});
    institutionApi.templates().then((all) => setTemplates(all.filter((t) => t.status === "ACTIVE"))).catch(() => {});
  }, []);

  function selectionFilters(): Record<string, unknown> {
    if (mode === "select") return { studentIds: Array.from(selected) };
    const f: Record<string, unknown> = {};
    if (filters.qualificationId) f.qualificationId = filters.qualificationId;
    if (filters.graduationYear) f.graduationYear = Number(filters.graduationYear);
    return f;
  }

  function toggleStudent(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handlePreview() {
    setError(null);
    setPreview(null);
    if (!templateId) {
      setError("Enter a certificate design ID.");
      return;
    }
    setPreviewing(true);
    try {
      const result = await institutionApi.previewBulkIssuance(templateId, selectionFilters());
      setPreview(result);
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't build a preview.");
    } finally {
      setPreviewing(false);
    }
  }

  async function handleCreate() {
    setConfirmingCreate(false);
    setError(null);
    setCreating(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const result = await institutionApi.createBulkIssuance(templateId, selectionFilters(), idempotencyKey);
      pollJob(result.job.id);
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't start bulk issuance.");
      setCreating(false);
    }
  }

  function pollJob(jobId: string) {
    const interval = setInterval(async () => {
      try {
        const status = await institutionApi.getJob(jobId);
        setJob(status);
        if (status.status === "COMPLETED" || status.status === "FAILED") {
          clearInterval(interval);
          setCreating(false);
        }
      } catch {
        clearInterval(interval);
        setCreating(false);
      }
    }, 2500);
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Bulk issuance">
      <div className="max-w-2xl rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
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

        <div className="mt-5 flex gap-2 text-xs">
          <button
            onClick={() => setMode("select")}
            className="rounded-full border px-3 py-1.5"
            style={{ borderColor: mode === "select" ? "var(--accent)" : "var(--border)", color: mode === "select" ? "var(--accent)" : "var(--ink-muted)" }}
          >
            Pick students
          </button>
          <button
            onClick={() => setMode("filter")}
            className="rounded-full border px-3 py-1.5"
            style={{ borderColor: mode === "filter" ? "var(--accent)" : "var(--border)", color: mode === "filter" ? "var(--accent)" : "var(--ink-muted)" }}
          >
            Filter by criteria
          </button>
        </div>

        {mode === "select" ? (
          <div className="mt-4 max-h-64 overflow-y-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
            {students.map((s) => (
              <label key={s.id} className="flex items-center gap-2 border-b px-3 py-2 text-xs last:border-0" style={{ borderColor: "var(--border)" }}>
                <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggleStudent(s.id)} />
                {[s.first_name, s.last_name].filter(Boolean).join(" ")} · {s.student_identifier}
              </label>
            ))}
            {students.length === 0 && <p className="px-3 py-3 text-xs text-ink-faint">No students yet.</p>}
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
              Domain
              <select
                value={filters.qualificationId}
                onChange={(e) => setFilters({ ...filters, qualificationId: e.target.value })}
                className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
                style={{ borderColor: "var(--border-strong)" }}
              >
                <option value="">Any</option>
                {qualifications.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
              Graduation year
              <input
                type="number"
                value={filters.graduationYear}
                onChange={(e) => setFilters({ ...filters, graduationYear: e.target.value })}
                className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
                style={{ borderColor: "var(--border-strong)" }}
              />
            </label>
          </div>
        )}

        {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

        <div className="mt-5 flex gap-3">
          <Button size="sm" variant="secondary" onClick={handlePreview} disabled={previewing}>
            {previewing ? "Checking…" : "Preview"}
          </Button>
          {preview && (
            <Button size="sm" onClick={() => setConfirmingCreate(true)} disabled={creating || preview.validCount === 0}>
              {creating ? "Starting…" : `Issue ${preview.validCount} certificates`}
            </Button>
          )}
        </div>

        {preview && (
          <div className="mt-4">
            {preview.sampleImageBase64 && (
              <>
                <p className="text-xs text-ink-faint">
                  Sample — {preview.sampleStudent?.name} · {preview.sampleStudent?.studentIdentifier}
                </p>
                <img
                  src={`data:image/webp;base64,${preview.sampleImageBase64}`}
                  alt="Sample certificate preview"
                  className="mt-2 w-full rounded-xl border shadow-2xl"
                  style={{ borderColor: "var(--border-strong)" }}
                />
              </>
            )}
            {preview.warnings && preview.warnings.length > 0 && (
              <div className="mt-3 rounded-lg border p-3 text-xs" style={{ borderColor: "var(--warning)" }}>
                <p style={{ color: "var(--warning)" }}>This design has some warnings:</p>
                <ul className="mt-1 list-disc pl-4 text-ink-muted">
                  {preview.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </div>
            )}
            <p className="mt-3 text-xs text-ink-muted">
              {preview.totalSelected} student{preview.totalSelected === 1 ? "" : "s"} matched · {preview.validCount} ready
              {preview.invalidCount > 0 && ` · ${preview.invalidCount} can't be issued (missing academic record)`}
            </p>
            {preview.students.length > 0 && (
              <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
                {preview.students.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between border-b px-3 py-2 text-xs last:border-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <span>{s.name} · {s.studentIdentifier}</span>
                    {!s.ready && <span style={{ color: "var(--danger)" }}>no academic record</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {job && (
          <div className="mt-4 rounded-lg border p-3 text-xs" style={{ borderColor: "var(--border)" }}>
            <p>Status: {job.status}{job.current_stage ? ` — ${job.current_stage}` : ""}</p>
            {job.status === "COMPLETED" && <p className="mt-1" style={{ color: "var(--success)" }}>Batch complete.</p>}
            {job.status === "FAILED" && <p className="mt-1" style={{ color: "var(--danger)" }}>{job.error_message ?? "Batch failed."}</p>}
          </div>
        )}
      </div>

      <ConfirmDialog
        request={
          confirmingCreate && preview
            ? {
                title: `Issue ${preview.validCount} certificate${preview.validCount === 1 ? "" : "s"}?`,
                message:
                  "This creates real, blockchain-anchored credentials for each matched student. Once issued, they can't be edited directly — only revoked and reissued individually if a correction is ever needed.",
                confirmLabel: "Confirm & issue",
              }
            : null
        }
        busy={creating}
        onConfirm={handleCreate}
        onCancel={() => setConfirmingCreate(false)}
      />
    </PortalLayout>
  );
}
