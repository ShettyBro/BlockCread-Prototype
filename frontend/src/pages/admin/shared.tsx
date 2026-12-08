/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import type { ApiScope, TenantStatus } from "../../api/admin";

export type Creds = { loginId: string; tempPassword: string; extra?: { label: string; value: string } };

export const ALL_SCOPES: ApiScope[] = [
  "READ_BASIC_CREDENTIAL",
  "READ_ACADEMIC_CREDENTIAL",
  "READ_CERTIFICATE_STATUS",
  "REQUEST_VERIFIABLE_CREDENTIAL",
  "REQUEST_VERIFIABLE_PRESENTATION",
  "REQUEST_ZKP_PROOF",
];

export function statusTone(status: TenantStatus): "success" | "danger" | "warning" {
  if (status === "ACTIVE") return "success";
  if (status === "PENDING") return "warning";
  return "danger";
}

export function TenantActions({
  status,
  busy,
  onStatus,
  onResetPassword,
}: {
  status: TenantStatus;
  busy: boolean;
  onStatus: (s: TenantStatus) => void;
  onResetPassword?: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {status !== "ACTIVE" && (
        <button
          disabled={busy}
          onClick={() => onStatus("ACTIVE")}
          className="rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-50"
          style={{ borderColor: "var(--success)", color: "var(--success)" }}
        >
          Reactivate
        </button>
      )}
      {status !== "SUSPENDED" && (
        <button
          disabled={busy}
          onClick={() => onStatus("SUSPENDED")}
          className="rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-50"
          style={{ borderColor: "var(--warning)", color: "var(--warning)" }}
        >
          Suspend
        </button>
      )}
      {status !== "DISABLED" && (
        <button
          disabled={busy}
          onClick={() => onStatus("DISABLED")}
          className="rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-50"
          style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
        >
          Disable
        </button>
      )}
      {onResetPassword && (
        <button
          disabled={busy}
          onClick={onResetPassword}
          className="rounded-full border px-2.5 py-1 text-[11px] disabled:opacity-50"
          style={{ borderColor: "var(--border-strong)", color: "var(--ink-muted)" }}
        >
          Reset password
        </button>
      )}
    </div>
  );
}

export function Field({
  label,
  value,
  onChange,
  required,
  mono,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  mono?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
      {label}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className={`rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none ${mono ? "font-mono text-xs" : ""}`}
        style={{ borderColor: "var(--border-strong)" }}
      />
    </label>
  );
}
