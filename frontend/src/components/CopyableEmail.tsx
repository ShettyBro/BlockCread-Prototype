/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";

// A single real, working contact address shown with a copy button.
export function CopyableEmail({ email = "contact@sudeepbro.works" }: { email?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(email);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="inline-flex items-center gap-2 font-mono text-xs" style={{ color: "var(--accent)" }}>
      <a href={`mailto:${email}`} className="hover:underline">
        {email}
      </a>
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy email address"
        title={copied ? "Copied" : "Copy email address"}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors"
        style={{ borderColor: "var(--border-strong)", color: copied ? "var(--success)" : "var(--ink-faint)" }}
      >
        {copied ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="9" y="9" width="12" height="12" rx="2" />
            <path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </svg>
        )}
      </button>
    </div>
  );
}
