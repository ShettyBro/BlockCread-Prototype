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
import { Pill } from "../../components/StatCard";
import { CopyableCodeBlock } from "../../components/CopyableCodeBlock";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi, type ApiScope, type TenantScope, type AdminApiClient, type ApiClientStatus } from "../../api/admin";
import { apiBaseUrl } from "../../api/client";
import { ADMIN_NAV } from "./nav";
import { ALL_SCOPES, Field } from "./shared";

function sampleRequestCode(clientId: string, clientSecret: string) {
  return `curl -X POST "${apiBaseUrl()}/api/v1/credentials/verification" \\
  -H "Authorization: Bearer ${clientId}:${clientSecret}" \\
  -H "Content-Type: application/json" \\
  -d '{"certificateId": "wUAoBQzSpR"}'`;
}

function statusTone(status: ApiClientStatus): "success" | "warning" | "danger" {
  if (status === "ACTIVE") return "success";
  if (status === "SUSPENDED") return "warning";
  return "danger";
}

export default function ApiClientsPage() {
  const { user } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [client, setClient] = useState({
    applicationName: "",
    organizationName: "",
    contactEmail: "",
    purpose: "",
    tenantScope: "GLOBAL_PLATFORM" as TenantScope,
    institutionId: "",
    recruiterId: "",
    expiresAt: "",
  });
  const [scopes, setScopes] = useState<Set<ApiScope>>(new Set());
  const [clientResult, setClientResult] = useState<{ clientId: string; clientSecret: string } | null>(null);

  const [clients, setClients] = useState<AdminApiClient[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<{ id: string; secret: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    applicationName: "",
    organizationName: "",
    contactEmail: "",
    purpose: "",
    status: "ACTIVE" as ApiClientStatus,
    expiresAt: "",
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function reload() {
    setLoadingClients(true);
    adminApi
      .apiClients()
      .then(setClients)
      .catch((err) => setRowError(isApiError(err) ? err.message : "Couldn't load API clients."))
      .finally(() => setLoadingClients(false));
  }

  useEffect(reload, []);

  function toggleScope(s: ApiScope) {
    setScopes((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  async function handleCreateApiClient(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setClientResult(null);
    if (scopes.size === 0) {
      setError("Choose at least one scope.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await adminApi.createApiClient({
        applicationName: client.applicationName,
        organizationName: client.organizationName,
        contactEmail: client.contactEmail || undefined,
        purpose: client.purpose || undefined,
        tenantScope: client.tenantScope,
        institutionId: client.tenantScope === "INSTITUTION" ? client.institutionId : undefined,
        recruiterId: client.tenantScope === "RECRUITER" ? client.recruiterId : undefined,
        scopes: Array.from(scopes),
        expiresAt: client.expiresAt || undefined,
      });
      setClientResult({ clientId: result.clientId, clientSecret: result.clientSecret });
      setClient({
        applicationName: "",
        organizationName: "",
        contactEmail: "",
        purpose: "",
        tenantScope: "GLOBAL_PLATFORM",
        institutionId: "",
        recruiterId: "",
        expiresAt: "",
      });
      setScopes(new Set());
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't create this API client.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRotateSecret(id: string) {
    setRowError(null);
    setBusyId(id);
    try {
      const result = await adminApi.rotateApiClientSecret(id);
      setRotatedSecret({ id, secret: result.clientSecret });
    } catch (err) {
      setRowError(isApiError(err) ? err.message : "Couldn't rotate this client's secret.");
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(c: AdminApiClient) {
    setEditingId(c.id);
    setEditForm({
      applicationName: c.applicationName,
      organizationName: c.organizationName,
      contactEmail: c.contactEmail ?? "",
      purpose: c.purpose ?? "",
      status: c.status,
      expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : "",
    });
  }

  async function handleSaveEdit(id: string) {
    setRowError(null);
    setBusyId(id);
    try {
      await adminApi.updateApiClient(id, {
        applicationName: editForm.applicationName,
        organizationName: editForm.organizationName,
        contactEmail: editForm.contactEmail,
        purpose: editForm.purpose,
        status: editForm.status,
        expiresAt: editForm.expiresAt || null,
      });
      setEditingId(null);
      reload();
    } catch (err) {
      setRowError(isApiError(err) ? err.message : "Couldn't save changes.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setRowError(null);
    setBusyId(id);
    try {
      await adminApi.deleteApiClient(id);
      setConfirmDeleteId(null);
      reload();
    } catch (err) {
      setRowError(isApiError(err) ? err.message : "Couldn't delete this client.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="API clients">
      {error && <p className="mb-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      <form onSubmit={handleCreateApiClient} className="grid max-w-2xl gap-3 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <p className="font-display text-lg">New API client</p>
        <Field label="Application name" value={client.applicationName} onChange={(v) => setClient({ ...client, applicationName: v })} required />
        <Field label="Organization name" value={client.organizationName} onChange={(v) => setClient({ ...client, organizationName: v })} required />
        <Field label="Contact email (optional)" value={client.contactEmail} onChange={(v) => setClient({ ...client, contactEmail: v })} />
        <Field label="Purpose (optional)" value={client.purpose} onChange={(v) => setClient({ ...client, purpose: v })} />

        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Expires (optional — leave blank for no expiry)
          <input
            type="date"
            value={client.expiresAt}
            onChange={(e) => setClient({ ...client, expiresAt: e.target.value })}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Tenant scope
          <select
            value={client.tenantScope}
            onChange={(e) => setClient({ ...client, tenantScope: e.target.value as TenantScope })}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <option value="GLOBAL_PLATFORM">Global platform</option>
            <option value="INSTITUTION">Single institution</option>
            <option value="RECRUITER">Single recruiter</option>
          </select>
        </label>
        {client.tenantScope === "INSTITUTION" && (
          <Field label="Institution ID" value={client.institutionId} onChange={(v) => setClient({ ...client, institutionId: v })} required mono />
        )}
        {client.tenantScope === "RECRUITER" && (
          <Field label="Recruiter ID" value={client.recruiterId} onChange={(v) => setClient({ ...client, recruiterId: v })} required mono />
        )}

        <div>
          <p className="mb-2 text-xs text-ink-muted">Scopes</p>
          <div className="flex flex-wrap gap-2">
            {ALL_SCOPES.map((s) => (
              <label key={s} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]" style={{ borderColor: "var(--border-strong)" }}>
                <input type="checkbox" checked={scopes.has(s)} onChange={() => toggleScope(s)} />
                {s.replaceAll("_", " ").toLowerCase()}
              </label>
            ))}
          </div>
        </div>

        <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Creating…" : "Create API client"}</Button>

        {clientResult && (
          <div className="mt-2 rounded-lg border p-3 text-xs" style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}>
            <p className="font-semibold" style={{ color: "var(--gold)" }}>Save the secret now — it's shown only once</p>
            <p className="mt-2 font-mono">Client ID: {clientResult.clientId}</p>
            <p className="font-mono">Client secret: {clientResult.clientSecret}</p>
            <p className="mt-3 text-ink-muted">
              Every partner endpoint takes this pair as{" "}
              <code className="font-mono">Authorization: Bearer &lt;clientId&gt;:&lt;clientSecret&gt;</code>.
              Here's a working example against the certificate-verification endpoint —
              swap the certificate ID for a real one this client is scoped to check:
            </p>
            <div className="mt-2">
              <CopyableCodeBlock code={sampleRequestCode(clientResult.clientId, clientResult.clientSecret)} />
            </div>
          </div>
        )}
      </form>

      <div className="mt-8">
        <p className="font-display text-lg">Existing clients</p>
        {rowError && <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>{rowError}</p>}
        {loadingClients ? (
          <p className="mt-3 text-sm text-ink-faint">Loading…</p>
        ) : clients.length === 0 ? (
          <p className="mt-3 text-sm text-ink-faint">No API clients yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b text-ink-faint uppercase" style={{ borderColor: "var(--border)" }}>
                  <th className="p-3 font-medium">Application</th>
                  <th className="p-3 font-medium">Scope</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium">Expires</th>
                  <th className="p-3 font-medium">Client ID</th>
                  <th className="p-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <>
                    <tr key={c.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                      <td className="p-3">
                        <p className="font-medium text-ink">{c.applicationName}</p>
                        <p className="text-ink-faint">{c.organizationName}</p>
                      </td>
                      <td className="p-3 text-ink-muted">{c.tenantScope.replaceAll("_", " ").toLowerCase()}</td>
                      <td className="p-3"><Pill tone={statusTone(c.status)}>{c.status}</Pill></td>
                      <td className="p-3 text-ink-muted">{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : "Never"}</td>
                      <td className="p-3 font-mono text-ink-faint">{c.clientId}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-3">
                          <button onClick={() => startEdit(c)} disabled={busyId === c.id} className="text-accent hover:underline disabled:opacity-50">
                            Edit
                          </button>
                          <button onClick={() => handleRotateSecret(c.id)} disabled={busyId === c.id} className="text-accent hover:underline disabled:opacity-50">
                            {busyId === c.id ? "…" : "Rotate secret"}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(c.id)}
                            disabled={busyId === c.id}
                            style={{ color: "var(--danger)" }}
                            className="hover:underline disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                    {rotatedSecret?.id === c.id && (
                      <tr style={{ borderColor: "var(--border)" }}>
                        <td colSpan={6} className="p-3">
                          <div className="rounded-lg border p-3" style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}>
                            <p className="font-semibold" style={{ color: "var(--gold)" }}>New secret — save it now, it won't be shown again</p>
                            <p className="mt-2 font-mono">{rotatedSecret.secret}</p>
                            <button onClick={() => setRotatedSecret(null)} className="mt-2 underline">Dismiss</button>
                          </div>
                        </td>
                      </tr>
                    )}
                    {editingId === c.id && (
                      <tr style={{ borderColor: "var(--border)" }}>
                        <td colSpan={6} className="p-3">
                          <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2" style={{ borderColor: "var(--border-strong)" }}>
                            <Field label="Application name" value={editForm.applicationName} onChange={(v) => setEditForm({ ...editForm, applicationName: v })} required />
                            <Field label="Organization name" value={editForm.organizationName} onChange={(v) => setEditForm({ ...editForm, organizationName: v })} required />
                            <Field label="Contact email" value={editForm.contactEmail} onChange={(v) => setEditForm({ ...editForm, contactEmail: v })} />
                            <Field label="Purpose" value={editForm.purpose} onChange={(v) => setEditForm({ ...editForm, purpose: v })} />
                            <label className="flex flex-col gap-1.5 text-ink-muted">
                              Status
                              <select
                                value={editForm.status}
                                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as ApiClientStatus })}
                                className="rounded-lg border bg-surface-raised px-3 py-2"
                                style={{ borderColor: "var(--border-strong)" }}
                              >
                                <option value="ACTIVE">Active</option>
                                <option value="SUSPENDED">Suspended</option>
                                <option value="REVOKED">Revoked</option>
                              </select>
                            </label>
                            <label className="flex flex-col gap-1.5 text-ink-muted">
                              Expires
                              <input
                                type="date"
                                value={editForm.expiresAt}
                                onChange={(e) => setEditForm({ ...editForm, expiresAt: e.target.value })}
                                className="rounded-lg border bg-surface-raised px-3 py-2"
                                style={{ borderColor: "var(--border-strong)" }}
                              />
                            </label>
                            <div className="flex gap-3 sm:col-span-2">
                              <Button size="sm" onClick={() => handleSaveEdit(c.id)} disabled={busyId === c.id}>
                                {busyId === c.id ? "Saving…" : "Save"}
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>Cancel</Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    {confirmDeleteId === c.id && (
                      <tr style={{ borderColor: "var(--border)" }}>
                        <td colSpan={6} className="p-3">
                          <div className="rounded-lg border p-3" style={{ borderColor: "var(--danger)" }}>
                            <p style={{ color: "var(--danger)" }}>
                              Permanently delete "{c.applicationName}"? Only possible if it has no activity history. Can't be undone.
                            </p>
                            <div className="mt-2 flex gap-3">
                              <button onClick={() => handleDelete(c.id)} disabled={busyId === c.id} style={{ color: "var(--danger)" }} className="underline">
                                {busyId === c.id ? "Deleting…" : "Yes, delete"}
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
      </div>
    </PortalLayout>
  );
}
