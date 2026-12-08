/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useIsDesktop } from "../hooks/useIsDesktop";

// Product decision: institution and recruiter tooling (login and every portal page) only
// ever renders on a tablet-or-larger screen. A phone visitor sees this instead, on both
// the login page and any deep link straight into the portal: never the real form/data.
export function DesktopOnlyGate({ children }: { children: ReactNode }) {
  const isDesktop = useIsDesktop();

  if (isDesktop === null) return null;

  if (!isDesktop) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 px-8 text-center" style={{ background: "var(--bg)" }}>
        <Link to="/" className="flex items-center gap-2">
          <img src="/logo.png" alt="" className="h-9 w-9" />
          <span className="font-brand text-2xl leading-none">BlockCred</span>
        </Link>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" style={{ color: "var(--accent)" }}>
          <rect x="4" y="2" width="16" height="20" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 18h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <p className="font-display text-xl font-medium">This needs a bigger screen</p>
        <p className="max-w-sm text-sm leading-relaxed text-ink-muted">
          Institution and recruiter tools are built for a tablet, laptop, or desktop —
          please switch to one of those to sign in. Checking a certificate and the student
          portal both still work fine on your phone.
        </p>
        <Link
          to="/"
          className="mt-2 rounded-lg px-5 py-2.5 text-sm font-medium text-black"
          style={{ background: "var(--accent)" }}
        >
          Back to home
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
