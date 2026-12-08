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
import { Pill } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type CertificateType } from "../../api/institution";
import { catalogApi, type CredentialFieldDefinition } from "../../api/catalog";
import { getInstitutionNav } from "./nav";

export default function CertificateTypesPage() {
  const { user } = useAuth();
  const [types, setTypes] = useState<CertificateType[]>([]);
  const [fields, setFields] = useState<CredentialFieldDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{ type: CertificateType; status: "ACTIVE" | "ARCHIVED" | "DRAFT" } | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [required, setRequired] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function reload() {
    setLoading(true);
    institutionApi
      .certificateTypes()
      .then(setTypes)
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load certificate types."))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);
  useEffect(() => {
    catalogApi.credentialFields().then(setFields).catch(() => {});
  }, []);

  function toggleRequired(fieldId: string) {
    setRequired((prev) => {
      const next = new Set(prev);
      if (next.has(fieldId)) next.delete(fieldId);
      else next.add(fieldId);
      return next;
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!category.trim() || !name.trim()) {
      setFormError("Category and name are required.");
      return;
    }
    setSubmitting(true);
    try {
      await institutionApi.createCertificateType({
        category: category.trim(),
        name: name.trim(),
        description: description.trim() || undefined,
        fieldDefinitions: Array.from(required).map((fieldDefinitionId) => ({ fieldDefinitionId, required: true })),
      });
      setCategory("");
      setName("");
      setDescription("");
      setRequired(new Set());
      setShowForm(false);
      reload();
    } catch (err) {
      setFormError(isApiError(err) ? err.message : "Couldn't create this certificate type.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetStatus(type: CertificateType, status: "ACTIVE" | "ARCHIVED" | "DRAFT") {
    setPendingStatus(null);
    setBusyId(type.id);
    setError(null);
    try {
      await institutionApi.setCertificateTypeStatus(type.id, status);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't update this certificate type.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Certificate types">
      <p className="text-sm text-ink-muted">
        Define the kinds of certificates your institution issues (e.g. "Degree
        Certificate," "Transcript") and which student information each one is expected to
        include. Only an active type shows up when designing a template or issuing a
        certificate.
      </p>

      <div className="mt-4">
        <Button size="sm" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Close" : "New certificate type"}
        </Button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="mt-4 grid max-w-lg gap-3 rounded-2xl border p-6"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Category
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Degree"
              required
              className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Degree Certificate"
              required
              className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Description (optional)
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>

          <div>
            <p className="text-xs text-ink-muted">Required information for this type</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {fields.map((f) => (
                <label key={f.id} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]" style={{ borderColor: "var(--border-strong)" }}>
                  <input type="checkbox" checked={required.has(f.id)} onChange={() => toggleRequired(f.id)} />
                  {f.field_key.replaceAll("_", " ").toLowerCase()}
                </label>
              ))}
              {fields.length === 0 && <span className="text-[11px] text-ink-faint">No fields loaded.</span>}
            </div>
          </div>

          {formError && <p className="text-xs" style={{ color: "var(--danger)" }}>{formError}</p>}

          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? "Creating…" : "Create certificate type"}
          </Button>
        </form>
      )}

      {error && <p className="mt-4 text-sm" style={{ color: "var(--danger)" }}>{error}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-ink-faint">Loading…</p>
      ) : types.length === 0 ? (
        <p className="mt-6 text-sm text-ink-faint">No certificate types yet.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-ink-faint uppercase" style={{ borderColor: "var(--border)" }}>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Required fields</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                  <td className="px-4 py-3">{t.name}</td>
                  <td className="px-4 py-3 text-ink-muted">{t.category}</td>
                  <td className="px-4 py-3 text-xs text-ink-faint">
                    {t.certificate_type_fields.filter((f) => f.required).length > 0
                      ? t.certificate_type_fields
                          .filter((f) => f.required)
                          .map((f) => f.credential_field_definitions.field_key.replaceAll("_", " ").toLowerCase())
                          .join(", ")
                      : "None"}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={t.status === "ACTIVE" ? "success" : t.status === "DRAFT" ? "warning" : "danger"}>{t.status}</Pill>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3 text-xs">
                      {t.status !== "ACTIVE" && (
                        <button
                          onClick={() => setPendingStatus({ type: t, status: "ACTIVE" })}
                          disabled={busyId === t.id}
                          className="text-accent hover:underline disabled:opacity-50"
                        >
                          Activate
                        </button>
                      )}
                      {t.status === "ACTIVE" && (
                        <button
                          onClick={() => setPendingStatus({ type: t, status: "ARCHIVED" })}
                          disabled={busyId === t.id}
                          style={{ color: "var(--warning)" }}
                          className="hover:underline disabled:opacity-50"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        request={
          pendingStatus
            ? {
                title: pendingStatus.status === "ACTIVE" ? "Activate this certificate type?" : "Archive this certificate type?",
                message:
                  pendingStatus.status === "ACTIVE"
                    ? `"${pendingStatus.type.name}" will become selectable when designing templates and issuing certificates.`
                    : `"${pendingStatus.type.name}" will no longer be selectable for new templates or issuance. Existing certificates already using it are unaffected.`,
                confirmLabel: pendingStatus.status === "ACTIVE" ? "Activate" : "Archive",
                danger: pendingStatus.status !== "ACTIVE",
              }
            : null
        }
        busy={busyId === pendingStatus?.type.id}
        onConfirm={() => pendingStatus && handleSetStatus(pendingStatus.type, pendingStatus.status)}
        onCancel={() => setPendingStatus(null)}
      />
    </PortalLayout>
  );
}
