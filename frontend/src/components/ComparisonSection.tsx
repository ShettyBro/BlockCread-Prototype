/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { motion } from "motion/react";

const COMPARISON_ROWS = [
  {
    label: "Can it be forged or edited after the fact?",
    paper: "Easy to fake, alter, or reprint",
    database: "Anyone with database access can quietly edit it",
    blockcred: "No — cryptographically signed and sealed on a public blockchain record the moment it's issued",
  },
  {
    label: "How is it verified?",
    paper: "A phone call or email to the registrar's office",
    database: "You have to trust the platform's word for it",
    blockcred: "Independently, by anyone, in seconds — re-checked live against the signature and on-chain record every time",
  },
  {
    label: "What if it's lost or damaged?",
    paper: "Gone for good — you're back to that phone call",
    database: "Fine, as long as that one platform stays up",
    blockcred: "Always re-accessible from the student's own account, forever",
  },
  {
    label: "Can you share just one detail?",
    paper: "All-or-nothing — you hand over the whole document",
    database: "Usually all-or-nothing too",
    blockcred: "Field-by-field consent, or a zero-knowledge proof of a single fact with nothing else revealed",
  },
  {
    label: "Does it plug into what you already run?",
    paper: "No — manual data entry every time",
    database: "Usually a closed platform of its own",
    blockcred: "W3C Verifiable Credentials + a partner API — connects to an existing ERP, SIS, or ATS",
  },
];

// Shared between the landing page and the verify page: the verify page is the single
// most-visited page (every QR scan and shared link lands here), so it carries the same
// "why this is actually better" case rather than only appearing on the marketing home page.
export function ComparisonSection() {
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      className="mx-auto max-w-7xl px-6 pb-24 lg:px-10"
    >
      <p className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase">The honest comparison</p>
      <h2 className="font-display mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
        Why not just use a normal certificate?
      </h2>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
        A paper certificate or a PDF looks official, but it can't actually prove
        anything on its own. A "digital" certificate stored in an ordinary database is
        only as trustworthy as whoever has admin access to it.
      </p>

      <div className="mt-8 overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr style={{ background: "var(--surface-raised)" }}>
              <th className="p-4 text-xs font-semibold text-ink-faint uppercase">&nbsp;</th>
              <th className="p-4 text-xs font-semibold text-ink-faint uppercase">Paper / PDF</th>
              <th className="p-4 text-xs font-semibold text-ink-faint uppercase">Database-only "digital"</th>
              <th className="p-4 text-xs font-semibold uppercase" style={{ color: "var(--accent)" }}>BlockCred</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON_ROWS.map((row) => (
              <tr key={row.label} className="border-t" style={{ borderColor: "var(--border)" }}>
                <td className="p-4 align-top text-sm font-medium">{row.label}</td>
                <td className="p-4 align-top text-xs leading-relaxed text-ink-faint">{row.paper}</td>
                <td className="p-4 align-top text-xs leading-relaxed text-ink-faint">{row.database}</td>
                <td className="p-4 align-top text-xs leading-relaxed" style={{ color: "var(--ink-muted)" }}>{row.blockcred}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.section>
  );
}
