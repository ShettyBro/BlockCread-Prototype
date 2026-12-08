/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
export function NumField({
  label,
  value,
  onChange,
  required,
  step,
  min,
  max,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  step?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
      {label}
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none disabled:opacity-60"
        style={{ borderColor: "var(--border-strong)" }}
      />
    </label>
  );
}
