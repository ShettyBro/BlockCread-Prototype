/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { AnimatePresence, motion } from "motion/react";
import { CopyableEmail } from "./CopyableEmail";

export type InfoRole = "institution" | "recruiter";

const CONTENT: Record<InfoRole, {
  title: string;
  tagline: string;
  who: string;
  benefits: string[];
}> = {
  institution: {
    title: "For Institutions",
    tagline: "Issue once. No more verification calls.",
    who: "Universities, colleges, and training providers who issue academic certificates and want every one of them to be independently trustworthy — without extra manual work on your end.",
    benefits: [
      "Set up a certificate design once, then issue as many as you need — single or in bulk.",
      "Every certificate is cryptographically signed with your institution's own key and anchored on-chain — nobody, including us, can quietly edit one after it's issued.",
      "Anyone can check if a certificate is real in seconds. Your registrar's office will not get calls or emails asking for verification anymore.",
      "Connects to what you already run: certificates and academic data are exposed through a standard W3C Verifiable Credentials API, so an existing ERP or student information system can integrate without a rebuild.",
      "Full control stays with you — student records, academic staff roles, and revocation are all managed from your own institution portal.",
    ],
  },
  recruiter: {
    title: "For Recruiters",
    tagline: "Skip the guesswork. Verify before you hire.",
    who: "Companies and HR teams who want a fast, trustworthy way to confirm a candidate's academic credentials before making a decision — without having to contact a registrar's office every time.",
    benefits: [
      "See eligible candidates for a role instantly, filtered by real academic criteria — grouped by institution, never an open student search.",
      "Request only the specific fields you actually need — a candidate approves or declines each request, field by field.",
      "Ask for a proof instead of the raw record — e.g. \"CGPA above 7.5\" — confirmed without ever seeing the candidate's exact grade.",
      "Every verification is a live, cryptographic check against the issuing institution's signature and the on-chain record — not a cached claim.",
      "Standard W3C Verifiable Presentation support means results integrate cleanly with an existing ATS or HR pipeline.",
    ],
  },
};

export function RoleInfoModal({ role, onClose }: { role: InfoRole | null; onClose: () => void }) {
  const content = role ? CONTENT[role] : null;

  return (
    <AnimatePresence>
      {content && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <div className="absolute inset-0" style={{ background: "rgba(2,4,10,0.7)", backdropFilter: "blur(6px)" }} />

          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.25 }}
            className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-7"
            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
          >
            <button
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-ink-faint hover:text-ink"
            >
              ✕
            </button>

            <p className="text-[11px] font-semibold tracking-[0.25em] text-accent uppercase">{content.title}</p>
            <p className="font-display mt-2 text-xl font-semibold tracking-tight">{content.tagline}</p>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">{content.who}</p>

            <ul className="mt-5 flex flex-col gap-2.5">
              {content.benefits.map((b) => (
                <li key={b} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full" style={{ background: "var(--accent)" }} />
                  {b}
                </li>
              ))}
            </ul>

            <div className="mt-6 rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface-raised)" }}>
              <p className="text-xs font-semibold text-ink">Ready to get started?</p>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Reach out and we'll set your organization up — accounts, roles, and your
                first certificate design or eligibility rule.
              </p>
              <div className="mt-3">
                <CopyableEmail />
              </div>
              <a
                href={`mailto:contact@sudeepbro.works?subject=${encodeURIComponent(
                  `Requesting demo credentials — BlockCred (${content.title})`,
                )}&body=${encodeURIComponent(
                  "Hi,\n\nI'd like to try BlockCred out and would appreciate a set of demo login credentials to explore the platform.\n\nThanks!",
                )}`}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:brightness-110"
                style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
              >
                Request demo credentials
              </a>
              <p className="mt-3 text-xs text-ink-faint">
                Want to talk to the developer directly?{" "}
                <a
                  href="https://github.com/ShettyBro"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold hover:underline"
                  style={{ color: "var(--gold)" }}
                >
                  ShettyBro
                </a>{" "}
                on GitHub.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
