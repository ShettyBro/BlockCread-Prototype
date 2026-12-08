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
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Pill } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type Template } from "../../api/institution";
import { getInstitutionNav } from "./nav";

export default function TemplatesPage() {
  const { user } = useAuth();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReactivateId, setConfirmReactivateId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function reload() {
    institutionApi
      .templates()
      .then(setTemplates)
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load your certificate designs."))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  async function handleDelete(id: string) {
    setError(null);
    setBusyId(id);
    try {
      await institutionApi.deleteTemplate(id);
      setConfirmDeleteId(null);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't delete this design.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleArchive(id: string) {
    setError(null);
    setBusyId(id);
    try {
      await institutionApi.archiveTemplate(id);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't deactivate this design.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReactivate(id: string) {
    setError(null);
    setBusyId(id);
    try {
      await institutionApi.reactivateTemplate(id);
      setConfirmReactivateId(null);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't reactivate this design.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Certificate designs">
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-ink-muted">{templates.length} design{templates.length === 1 ? "" : "s"}</p>
        <Link to="/institution/templates/new">
          <Button size="sm">Design a new certificate</Button>
        </Link>
      </div>

      {error && <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p>}
      {loading ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : templates.length === 0 ? (
        <div className="rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <p className="font-display text-lg">No designs yet</p>
          <p className="mt-2 max-w-md text-sm text-ink-muted">
            Upload your own certificate background, place the student name, course, and
            other details on it, then activate it for issuing.
          </p>
          <Link to="/institution/templates/new">
            <Button size="sm" className="mt-4">Design a new certificate</Button>
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-ink-faint uppercase" style={{ borderColor: "var(--border)" }}>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Orientation</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium">Design ID</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <>
                  <tr key={t.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                    <td className="px-4 py-3">
                      {t.status === "DRAFT" ? (
                        <Link to={`/institution/templates/${t.id}/edit`} className="text-accent hover:underline">
                          {t.name}
                        </Link>
                      ) : (
                        t.name
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Pill tone={t.status === "ACTIVE" ? "success" : t.status === "DRAFT" ? "warning" : "danger"}>{t.status}</Pill>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{t.orientation === "LANDSCAPE" ? "Landscape" : "Portrait"}</td>
                    <td className="px-4 py-3 text-ink-muted">{new Date(t.created_at).toLocaleDateString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-faint">{t.id}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-3 text-xs">
                        {t.status === "DRAFT" && (
                          <>
                            <Link to={`/institution/templates/${t.id}/edit`} className="text-accent hover:underline">
                              Edit
                            </Link>
                            <button
                              onClick={() => setConfirmDeleteId(t.id)}
                              disabled={busyId === t.id}
                              className="hover:underline disabled:opacity-50"
                              style={{ color: "var(--danger)" }}
                            >
                              Delete
                            </button>
                          </>
                        )}
                        {t.status === "ACTIVE" && (
                          <button
                            onClick={() => handleArchive(t.id)}
                            disabled={busyId === t.id}
                            className="hover:underline disabled:opacity-50"
                            style={{ color: "var(--warning)" }}
                          >
                            {busyId === t.id ? "…" : "Deactivate"}
                          </button>
                        )}
                        {t.status === "ARCHIVED" && (
                          <button
                            onClick={() => setConfirmReactivateId(t.id)}
                            disabled={busyId === t.id}
                            className="text-accent hover:underline disabled:opacity-50"
                          >
                            {busyId === t.id ? "…" : "Activate"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {confirmDeleteId === t.id && (
                    <tr style={{ borderColor: "var(--border)" }}>
                      <td colSpan={6} className="px-4 pb-3">
                        <div className="rounded-lg border p-3 text-xs" style={{ borderColor: "var(--danger)" }}>
                          <p style={{ color: "var(--danger)" }}>
                            Permanently delete "{t.name}"? This removes it and its uploaded background from storage. Can't be undone.
                          </p>
                          <div className="mt-2 flex gap-3">
                            <button onClick={() => handleDelete(t.id)} disabled={busyId === t.id} style={{ color: "var(--danger)" }} className="underline">
                              {busyId === t.id ? "Deleting…" : "Yes, delete"}
                            </button>
                            <button onClick={() => setConfirmDeleteId(null)} className="underline text-ink-faint">Cancel</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        request={
          confirmReactivateId
            ? {
                title: "Activate this design?",
                message: "This template will become available for certificate issuance again.",
                confirmLabel: "Activate",
              }
            : null
        }
        busy={busyId === confirmReactivateId}
        onConfirm={() => confirmReactivateId && handleReactivate(confirmReactivateId)}
        onCancel={() => setConfirmReactivateId(null)}
      />
    </PortalLayout>
  );
}
