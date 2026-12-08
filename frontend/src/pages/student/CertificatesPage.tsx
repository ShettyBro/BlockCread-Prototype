/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { StatCard } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { studentApi, type MyCertificate } from "../../api/student";
import { STUDENT_NAV } from "./nav";

export default function CertificatesPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<MyCertificate[]>([]);
  const [jobsOpen, setJobsOpen] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ id: string; url: string } | null>(null);
  const [viewLoadingId, setViewLoadingId] = useState<string | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);

  useEffect(() => {
    studentApi
      .certificates()
      .then((r) => setItems(r.items))
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load your certificates."))
      .finally(() => setLoading(false));
    studentApi.jobs().then((jobs) => setJobsOpen(jobs.length)).catch(() => {});
  }, []);

  async function handleView(id: string) {
    setViewError(null);
    setViewLoadingId(id);
    try {
      const { url } = await studentApi.viewImage(id);
      setViewing({ id, url });
    } catch (err) {
      setViewError(isApiError(err) ? err.message : "Couldn't open this certificate.");
    } finally {
      setViewLoadingId(null);
    }
  }

  const validCount = items.filter((c) => c.status === "VALID" || c.status === "ISSUED").length;

  return (
    <PortalLayout roleLabel="Student" displayName={user?.displayName ?? ""} navItems={STUDENT_NAV} title="My certificates">
      {error && <p className="mb-4 text-sm" style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Certificates" value={String(items.length)} />
        <StatCard label="Currently valid" value={String(validCount)} />
        <StatCard label="Jobs open" value={jobsOpen != null ? String(jobsOpen) : "—"} />
      </div>

      {viewError && <p className="mt-4 text-xs" style={{ color: "var(--danger)" }}>{viewError}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-ink-faint">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-6 text-sm text-ink-faint">No certificates issued to you yet.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-ink-faint uppercase" style={{ borderColor: "var(--border)" }}>
                <th className="px-4 py-3 font-medium">Certificate</th>
                <th className="px-4 py-3 font-medium">Certificate ID</th>
                <th className="px-4 py-3 font-medium">Course</th>
                <th className="px-4 py-3 font-medium">Issued</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">View</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                  <td className="px-4 py-3">{c.certificateType}</td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-faint">{c.certificateId}</td>
                  <td className="px-4 py-3 text-ink-muted">{c.course ?? "—"}</td>
                  <td className="px-4 py-3 text-ink-muted">{c.issuedAt ? new Date(c.issuedAt).toLocaleDateString() : "—"}</td>
                  <td
                    className="px-4 py-3"
                    style={{
                      color:
                        c.status === "ISSUED" || c.status === "VALID"
                          ? "var(--success)"
                          : c.status === "REVOKED" || c.status === "FAILED"
                            ? "var(--danger)"
                            : "var(--ink-muted)",
                    }}
                  >
                    {c.status}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleView(c.id)}
                      disabled={viewLoadingId === c.id}
                      className="text-xs text-accent hover:underline disabled:opacity-50"
                    >
                      {viewLoadingId === c.id ? "Loading…" : "View"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: "color-mix(in srgb, black 60%, transparent)" }}
          onClick={() => setViewing(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="relative max-h-[85vh] max-w-3xl overflow-hidden rounded-2xl border"
            style={{ borderColor: "var(--gold)", aspectRatio: "1.414 / 1", background: "var(--surface)" }}
          >
            <img src={viewing.url} alt="Certificate" className="h-full w-full object-contain select-none" draggable={false} />
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              style={{ transform: "rotate(-24deg)" }}
            >
              <span
                className="px-4 text-center text-[11px] font-bold tracking-wide whitespace-nowrap opacity-25 sm:text-2xl sm:tracking-widest"
                style={{ color: "var(--danger)" }}
              >
                VERIFICATION COPY — NOT FOR DOWNLOAD
              </span>
            </div>
            <button
              onClick={() => setViewing(null)}
              className="absolute right-3 top-3 rounded-full border px-4 py-2 text-xs"
              style={{ borderColor: "var(--border-strong)", background: "var(--surface)" }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
