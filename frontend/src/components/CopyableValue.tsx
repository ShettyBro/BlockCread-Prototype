/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";

// A single labeled value (login ID, temp password, an internal ID, etc.) with a
// click-to-copy button next to it: same interaction as CopyableEmail, generalized to any
// short text value instead of only an email/mailto link.
export function CopyableValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex items-start gap-2 font-mono text-xs">
      <span className="break-all">
        {label}: {value}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${label}`}
        title={copied ? "Copied" : `Copy ${label}`}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors"
        style={{ borderColor: "var(--border-strong)", color: copied ? "var(--success)" : "var(--ink-faint)" }}
      >
        {copied ? (
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="9" y="9" width="12" height="12" rx="2" />
            <path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </svg>
        )}
      </button>
    </div>
  );
}
