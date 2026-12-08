/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";

// A dark, monospace, copy-to-clipboard code block: the same pattern most API-partner
// dashboards use to show a working sample request right next to a freshly generated key,
// so an integrator can copy-paste it instead of guessing the request shape.
export function CopyableCodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: "var(--border-strong)" }}>
      <div
        className="flex items-center justify-between border-b px-3 py-1.5"
        style={{ borderColor: "var(--border-strong)", background: "rgba(255,255,255,0.03)" }}
      >
        <span className="text-[10px] tracking-widest text-ink-faint uppercase">{label ?? "Sample request"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
          style={{ color: copied ? "var(--success)" : "var(--ink-faint)" }}
        >
          {copied ? (
            <>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              Copied
            </>
          ) : (
            <>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="9" y="9" width="12" height="12" rx="2" />
                <path d="M5 15V5a2 2 0 0 1 2-2h10" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      <pre
        className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre"
        style={{ background: "rgba(0,0,0,0.25)", color: "var(--ink-muted)" }}
      >
        {code}
      </pre>
    </div>
  );
}
