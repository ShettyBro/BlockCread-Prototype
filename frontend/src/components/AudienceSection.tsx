/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import type { InfoRole } from "./RoleInfoModal";

const AUDIENCES: { tag: string; title: string; body: string; cta: string; role: InfoRole }[] = [
  {
    tag: "For institutions",
    title: "Issue once. No more verification calls.",
    body: "Set up your certificate design once, then issue as many as you need. Every one is automatically checkable by anyone, forever.",
    cta: "What this means for you",
    role: "institution",
  },
  {
    tag: "For recruiters",
    title: "Skip the guesswork. Verify before you hire.",
    body: "Request only what you actually need to know, with the candidate's permission — and get a straight yes or no.",
    cta: "What this means for you",
    role: "recruiter",
  },
];

// Shared between the landing page and the verify page. Institution/recruiter cards open
// the same info popup as the hero buttons (prospects get the pitch, not a login form);
// students already have accounts through their institution, so that card goes straight
// to the real student login.
export function AudienceSection({ onOpenInfo }: { onOpenInfo: (role: InfoRole) => void }) {
  return (
    <div className="mx-auto max-w-7xl px-6 pb-24 lg:px-10">
      <p className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase">Built for everyone in the loop</p>
      <div className="mt-10 grid gap-6 sm:grid-cols-3">
        {AUDIENCES.map((a, i) => (
          <motion.div
            key={a.tag}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ delay: i * 0.08 }}
            className="flex flex-col rounded-2xl border p-6"
            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
          >
            <p className="text-[10px] tracking-[0.25em] text-accent uppercase">{a.tag}</p>
            <p className="font-display mt-3 text-lg font-medium">{a.title}</p>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">{a.body}</p>
            <button
              onClick={() => onOpenInfo(a.role)}
              className="mt-5 text-left text-sm font-medium text-accent underline underline-offset-4"
            >
              {a.cta} →
            </button>
          </motion.div>
        ))}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ delay: 0.16 }}
          className="flex flex-col rounded-2xl border p-6"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <p className="text-[10px] tracking-[0.25em] text-accent uppercase">For students</p>
          <p className="font-display mt-3 text-lg font-medium">Your certificates, always provable, always yours.</p>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">
            Keep every certificate you've earned in one place, and choose exactly who
            gets to see what.
          </p>
          <Link to="/student/login" className="mt-5 text-sm font-medium text-accent underline underline-offset-4">
            Go to student login →
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
