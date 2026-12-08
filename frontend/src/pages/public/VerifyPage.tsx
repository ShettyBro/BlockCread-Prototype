/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";
import { motion } from "motion/react";
import { useParams } from "react-router-dom";
import { SiteHeader } from "../../components/SiteHeader";
import { VerificationFlow } from "../../components/VerificationFlow";
import { AmbientGlow } from "../../components/AmbientGlow";
import { DeveloperCredit } from "../../components/DeveloperCredit";
import { RoleInfoModal, type InfoRole } from "../../components/RoleInfoModal";
import { ComparisonSection } from "../../components/ComparisonSection";
import { AudienceSection } from "../../components/AudienceSection";

export default function VerifyPage() {
  const { certificateId } = useParams<{ certificateId?: string }>();
  const [infoRole, setInfoRole] = useState<InfoRole | null>(null);

  return (
    <div className="relative min-h-screen">
      <AmbientGlow />
      <SiteHeader />

      <section className="mx-auto max-w-7xl px-6 pt-20 pb-12 lg:px-10">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase"
        >
          Check a certificate
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="font-display mt-4 max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl"
        >
          Is this certificate real?
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
          className="mt-4 max-w-md text-sm leading-relaxed text-ink-muted"
        >
          Enter the certificate ID printed on the document, or scan its code. You'll get
          a straight answer, no account needed.
        </motion.p>
      </section>

      <section className="mx-auto max-w-7xl px-6 pb-24 lg:px-10">
        <VerificationFlow initialCertId={certificateId} />
      </section>

      {/* This is the single most-visited page on the site (every QR scan and shared
          verification link lands here): it carries the same attraction content as the
          landing page, not just the verification tool. */}
      <ComparisonSection />
      <AudienceSection onOpenInfo={setInfoRole} />

      {/* Client-attraction strip: this page also has to sell the product */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        className="mx-auto max-w-7xl px-6 pb-24 lg:px-10"
      >
        <div
          className="flex flex-col items-start justify-between gap-6 rounded-2xl border p-8 sm:flex-row sm:items-center sm:p-10"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <div>
            <p className="font-display text-xl font-medium">Run an institution?</p>
            <p className="mt-2 max-w-md text-sm text-ink-muted">
              This is exactly what your graduates' certificates could look like.
              Anyone can check them in seconds — no phone calls to your office needed.
            </p>
          </div>
          <button
            onClick={() => setInfoRole("institution")}
            className="shrink-0 rounded-lg px-6 py-3 text-sm font-semibold text-black"
            style={{ background: "var(--accent)" }}
          >
            Get started as an institution
          </button>
        </div>
      </motion.section>

      <footer className="flex flex-col items-center gap-2 border-t px-6 py-10 text-center" style={{ borderColor: "var(--border)" }}>
        <p className="text-xs text-ink-faint">BlockCred — certificates people can trust.</p>
        <DeveloperCredit />
      </footer>

      <RoleInfoModal role={infoRole} onClose={() => setInfoRole(null)} />
    </div>
  );
}
