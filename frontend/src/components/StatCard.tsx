/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div
      className="rounded-2xl border p-5"
      style={{ borderColor: "var(--border)", background: "var(--surface)" }}
    >
      <p className="text-xs text-ink-faint">{label}</p>
      <p className="font-display mt-2 text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs" style={{ color: "var(--success)" }}>{hint}</p>}
    </div>
  );
}

export function Pill({ tone, children }: { tone: "success" | "danger" | "warning"; children: React.ReactNode }) {
  const colorVar = tone === "success" ? "var(--success)" : tone === "danger" ? "var(--danger)" : "var(--warning)";
  const bgVar = tone === "success" ? "var(--success-soft)" : tone === "danger" ? "var(--danger-soft)" : "var(--warning-soft)";
  return (
    <span className="rounded-full px-3 py-1 text-xs font-medium" style={{ color: colorVar, background: bgVar }}>
      {children}
    </span>
  );
}
