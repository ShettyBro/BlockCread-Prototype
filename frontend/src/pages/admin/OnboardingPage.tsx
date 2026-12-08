/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { CopyableValue } from "../../components/CopyableValue";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi } from "../../api/admin";
import { ADMIN_NAV } from "./nav";
import { Field, type Creds } from "./shared";

export default function OnboardingPage() {
  const { user } = useAuth();
  const [sub, setSub] = useState<"institution" | "recruiter">("institution");
  const [creds, setCreds] = useState<Creds | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inst, setInst] = useState({ name: "", adminName: "", phone: "" });
  const [rec, setRec] = useState({ organizationName: "", hrName: "", hrPhone: "", officialWebsite: "" });

  async function handleCreateInstitution(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await adminApi.createInstitution(inst.name, inst.adminName, inst.phone);
      setCreds({
        loginId: result.admin.loginId,
        tempPassword: result.admin.tempPassword,
        extra: { label: "Institution ID", value: result.institution.id },
      });
      setInst({ name: "", adminName: "", phone: "" });
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't create this institution.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateRecruiter(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await adminApi.createRecruiter(rec.organizationName, rec.hrName, rec.hrPhone || undefined, rec.officialWebsite || undefined);
      setCreds({ loginId: result.hrUser.loginId, tempPassword: result.hrUser.tempPassword });
      setRec({ organizationName: "", hrName: "", hrPhone: "", officialWebsite: "" });
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't create this recruiter.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalLayout roleLabel="Admin" displayName={user?.displayName ?? ""} navItems={ADMIN_NAV} title="Onboarding">
      <p className="text-xs text-ink-faint">
        Adding an institution's own Academic Manager or Placement Officer accounts is done
        by that institution's own admin, from their Institution portal's Staff page — not
        from here.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {(["institution", "recruiter"] as const).map((s) => (
          <button
            key={s}
            onClick={() => { setSub(s); setCreds(null); setError(null); }}
            className="rounded-full border px-3 py-1.5 text-[11px]"
            style={{ borderColor: sub === s ? "var(--gold)" : "var(--border)", color: sub === s ? "var(--gold)" : "var(--ink-faint)" }}
          >
            {s === "institution" ? "New institution" : "New recruiter"}
          </button>
        ))}
      </div>

      {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

      {creds && (
        <div className="mt-5 rounded-2xl border p-5 text-sm" style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}>
          <p className="font-semibold" style={{ color: "var(--gold)" }}>Created — save these credentials now</p>
          <div className="mt-2 flex flex-col gap-1.5">
            <CopyableValue label="Login ID" value={creds.loginId} />
            <CopyableValue label="Temporary password" value={creds.tempPassword} />
            {creds.extra && <CopyableValue label={creds.extra.label} value={creds.extra.value} />}
          </div>
          <button onClick={() => setCreds(null)} className="mt-3 text-xs underline">Dismiss</button>
        </div>
      )}

      {sub === "institution" && (
        <form onSubmit={handleCreateInstitution} className="mt-5 grid max-w-md gap-3 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <Field label="Institution name" value={inst.name} onChange={(v) => setInst({ ...inst, name: v })} required />
          <Field label="Admin's full name" value={inst.adminName} onChange={(v) => setInst({ ...inst, adminName: v })} required />
          <Field label="Phone" value={inst.phone} onChange={(v) => setInst({ ...inst, phone: v })} required />
          <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Creating…" : "Create institution"}</Button>
        </form>
      )}

      {sub === "recruiter" && (
        <form onSubmit={handleCreateRecruiter} className="mt-5 grid max-w-md gap-3 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <Field label="Organization name" value={rec.organizationName} onChange={(v) => setRec({ ...rec, organizationName: v })} required />
          <Field label="HR contact name" value={rec.hrName} onChange={(v) => setRec({ ...rec, hrName: v })} required />
          <Field label="HR phone (optional)" value={rec.hrPhone} onChange={(v) => setRec({ ...rec, hrPhone: v })} />
          <Field label="Official website (optional)" value={rec.officialWebsite} onChange={(v) => setRec({ ...rec, officialWebsite: v })} />
          <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Creating…" : "Create recruiter"}</Button>
        </form>
      )}
    </PortalLayout>
  );
}
