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
import { CopyableValue } from "../../components/CopyableValue";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { adminApi, type InstitutionStaffMember } from "../../api/admin";
import { getInstitutionNav } from "./nav";

type StaffRole = "ACADEMIC_MANAGER" | "PLACEMENT_OFFICER";
type PendingAction = { kind: "create" } | { kind: "status"; staff: InstitutionStaffMember; status: "ACTIVE" | "SUSPENDED" | "DISABLED" };

const ROLE_LABEL: Record<StaffRole, string> = { ACADEMIC_MANAGER: "Academic manager", PLACEMENT_OFFICER: "Placement officer" };

export default function StaffPage() {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<StaffRole>("ACADEMIC_MANAGER");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creds, setCreds] = useState<{ loginId: string; tempPassword: string; name: string; role: StaffRole } | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const [staff, setStaff] = useState<InstitutionStaffMember[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

  function loadStaff() {
    if (!user?.institutionId) return;
    setStaffLoading(true);
    adminApi
      .institutionUsers(user.institutionId)
      .then(setStaff)
      .catch((err) => setStaffError(isApiError(err) ? err.message : "Couldn't load existing staff."))
      .finally(() => setStaffLoading(false));
  }

  useEffect(loadStaff, [user?.institutionId]);

  function openCreateConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setPendingAction({ kind: "create" });
  }

  async function handleCreate() {
    setPendingAction(null);
    setError(null);
    setCreds(null);
    if (!user?.institutionId) return;
    setSubmitting(true);
    try {
      const result = await adminApi.createInstitutionUser(user.institutionId, name, role, phone || undefined);
      setCreds({ loginId: result.loginId, tempPassword: result.tempPassword, name, role });
      setName("");
      setPhone("");
      loadStaff();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't add this staff member.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetStatus(member: InstitutionStaffMember, status: "ACTIVE" | "SUSPENDED" | "DISABLED") {
    setPendingAction(null);
    if (!user?.institutionId) return;
    setStaffError(null);
    setBusyStaffId(member.id);
    try {
      await adminApi.setInstitutionUserStatus(user.institutionId, member.id, status);
      loadStaff();
    } catch (err) {
      setStaffError(isApiError(err) ? err.message : "Couldn't update this account.");
    } finally {
      setBusyStaffId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Staff">
      <p className="text-sm text-ink-muted">
        Add an Academic Manager (manages students and academic records) or a Placement
        Officer (browses recruiter jobs and eligible candidates) for your institution.
      </p>

      <form
        onSubmit={openCreateConfirm}
        className="mt-5 grid max-w-md gap-3 rounded-2xl border p-6"
        style={{ borderColor: "var(--border)", background: "var(--surface)" }}
      >
        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Full name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Phone (optional)
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          Role
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as StaffRole)}
            className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <option value="ACADEMIC_MANAGER">Academic manager</option>
            <option value="PLACEMENT_OFFICER">Placement officer</option>
          </select>
        </label>

        {error && <p className="text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

        <Button type="submit" size="sm" disabled={submitting}>
          {submitting ? "Adding…" : "Add staff member"}
        </Button>
      </form>

      {creds && (
        <div
          className="mt-5 max-w-md rounded-2xl border p-5 text-sm"
          style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}
        >
          <p className="font-semibold" style={{ color: "var(--gold)" }}>Added — save these credentials now</p>
          <p className="mt-1 text-xs text-ink-muted">This is the only time the temporary password is shown.</p>
          <div className="mt-2 flex flex-col gap-1.5 text-xs text-ink-muted">
            <p>Name: {creds.name}</p>
            <p>Role: {ROLE_LABEL[creds.role]}</p>
          </div>
          <div className="mt-2 flex flex-col gap-1.5">
            <CopyableValue label="Login ID" value={creds.loginId} />
            <CopyableValue label="Temporary password" value={creds.tempPassword} />
          </div>
          <button onClick={() => setCreds(null)} className="mt-3 text-xs underline">Dismiss</button>
        </div>
      )}

      <p className="mt-8 font-display text-lg">Existing staff</p>
      {staffError && <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>{staffError}</p>}
      {staffLoading ? (
        <p className="mt-2 text-sm text-ink-faint">Loading…</p>
      ) : staff.length === 0 ? (
        <p className="mt-2 text-sm text-ink-faint">No Academic Managers or Placement Officers yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-ink-faint uppercase" style={{ borderColor: "var(--border)" }}>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Login ID</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                  <td className="px-4 py-3">{s.displayName}</td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-faint">{s.loginId}</td>
                  <td className="px-4 py-3 text-ink-muted">{ROLE_LABEL[s.role]}</td>
                  <td
                    className="px-4 py-3"
                    style={{ color: s.status === "ACTIVE" ? "var(--success)" : "var(--danger)" }}
                  >
                    {s.status}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3 text-xs">
                      {s.status === "ACTIVE" ? (
                        <button
                          onClick={() => setPendingAction({ kind: "status", staff: s, status: "SUSPENDED" })}
                          disabled={busyStaffId === s.id}
                          style={{ color: "var(--warning)" }}
                          className="hover:underline disabled:opacity-50"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          onClick={() => setPendingAction({ kind: "status", staff: s, status: "ACTIVE" })}
                          disabled={busyStaffId === s.id}
                          style={{ color: "var(--success)" }}
                          className="hover:underline disabled:opacity-50"
                        >
                          Reactivate
                        </button>
                      )}
                      {s.status !== "DISABLED" && (
                        <button
                          onClick={() => setPendingAction({ kind: "status", staff: s, status: "DISABLED" })}
                          disabled={busyStaffId === s.id}
                          style={{ color: "var(--danger)" }}
                          className="hover:underline disabled:opacity-50"
                        >
                          Disable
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
          pendingAction?.kind === "create"
            ? {
                title: "Create this institution user?",
                message: `${name.trim()} will be created as ${role === "ACADEMIC_MANAGER" ? "an Academic Manager" : "a Placement Officer"} with a temporary password you'll need to share with them securely.`,
                confirmLabel: "Create user",
              }
            : pendingAction?.kind === "status"
              ? {
                  title:
                    pendingAction.status === "ACTIVE"
                      ? "Reactivate this account?"
                      : pendingAction.status === "SUSPENDED"
                        ? "Suspend this account?"
                        : "Disable this account?",
                  message:
                    pendingAction.status === "ACTIVE"
                      ? `${pendingAction.staff.displayName} will be able to log in again.`
                      : `${pendingAction.staff.displayName} will no longer be able to log in${pendingAction.status === "DISABLED" ? ". This is meant to be permanent — use Suspend instead for a temporary hold" : ", and any active session is ended immediately"}.`,
                  confirmLabel: pendingAction.status === "ACTIVE" ? "Reactivate" : pendingAction.status === "SUSPENDED" ? "Suspend" : "Disable",
                  danger: pendingAction.status !== "ACTIVE",
                }
              : null
        }
        busy={pendingAction?.kind === "create" ? submitting : busyStaffId === (pendingAction?.kind === "status" ? pendingAction.staff.id : null)}
        onConfirm={() => {
          if (pendingAction?.kind === "create") handleCreate();
          if (pendingAction?.kind === "status") handleSetStatus(pendingAction.staff, pendingAction.status);
        }}
        onCancel={() => setPendingAction(null)}
      />
    </PortalLayout>
  );
}
