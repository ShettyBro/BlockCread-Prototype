/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { SiteHeader } from "../../components/SiteHeader";
import { AmbientGlow } from "../../components/AmbientGlow";
import { HeroVisual } from "../../components/HeroVisual";
import { DeveloperCredit } from "../../components/DeveloperCredit";
import { RoleInfoModal, type InfoRole } from "../../components/RoleInfoModal";
import { ComparisonSection } from "../../components/ComparisonSection";
import { AudienceSection } from "../../components/AudienceSection";
import { verificationApi, type PublicStats } from "../../api/verification";

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "An institution issues it",
    body: "Your university or training provider creates the certificate once, in our system. It gets hashed, signed, and locked the moment it's issued.",
  },
  {
    step: "02",
    title: "It's sealed on-chain",
    body: "A fingerprint of the certificate is written to a public blockchain record. From that point on, nobody — including us — can quietly edit it.",
  },
  {
    step: "03",
    title: "Anyone can check it",
    body: "Enter the certificate ID or scan its QR code. We re-verify the signature and the on-chain record live, every single time — not from a cache.",
  },
  {
    step: "04",
    title: "You control who sees what",
    body: "Students approve exactly which details a recruiter gets, down to individual fields — or prove a fact like \"CGPA above 7.5\" without revealing the number.",
  },
];

const FEATURES = [
  {
    title: "Certificates that can't be faked",
    body: "Every certificate is locked and sealed the moment it's issued. Nobody — not even us — can quietly change it afterwards.",
  },
  {
    title: "Checked in seconds",
    body: "Anyone can confirm a certificate is real just by entering its ID — no phone calls, no waiting on the institution to reply.",
  },
  {
    title: "Students stay in control",
    body: "A recruiter can only see what a student agrees to share. Nothing is ever handed out automatically.",
  },
  {
    title: "Prove a fact, not the full record",
    body: "A student can prove things like \"my grade is above X\" without showing their exact grade to anyone.",
  },
];

const FOOTER_LINKS = [
  { label: "Check a certificate", to: "/verify" },
  { label: "Institution login", to: "/institution/login" },
  { label: "Student login", to: "/student/login" },
  { label: "Recruiter login", to: "/recruiter/login" },
  { label: "Technical reference", to: "/dev-info" },
];

export default function LandingPage() {
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [infoRole, setInfoRole] = useState<InfoRole | null>(null);

  useEffect(() => {
    verificationApi.stats().then(setStats).catch(() => {});
  }, []);

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <AmbientGlow />
      <SiteHeader />

      {/* Hero: two-column, left-aligned like a normal marketing site, not a centered slide */}
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-6 pt-20 pb-24 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:px-10 lg:pt-28 lg:pb-32">
        <div>
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase"
          >
            A safer way to prove a certificate is real
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="font-display mt-5 text-5xl leading-[1.05] font-semibold tracking-tight sm:text-6xl lg:text-[4rem]"
          >
            Certificates people
            <br />
            can actually trust.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }}
            className="mt-6 max-w-lg text-base leading-relaxed text-ink-muted"
          >
            BlockCred lets institutions issue certificates that can be checked by anyone in
            seconds, gives students control over who sees their records, and gives
            recruiters a straight answer before they hire — backed by a public blockchain
            record instead of a database anyone with admin access could quietly edit.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.24 }}
            className="mt-9 flex flex-wrap items-center gap-4"
          >
            <Link
              to="/verify"
              className="rounded-lg px-6 py-3.5 text-sm font-semibold text-black"
              style={{ background: "var(--accent)" }}
            >
              Check a certificate
            </Link>
            <button
              onClick={() => setInfoRole("institution")}
              className="rounded-lg border px-6 py-3.5 text-sm font-semibold"
              style={{ borderColor: "var(--border-strong)" }}
            >
              I'm an institution
            </button>
            <button
              onClick={() => setInfoRole("recruiter")}
              className="rounded-lg border px-6 py-3.5 text-sm font-semibold"
              style={{ borderColor: "var(--border-strong)" }}
            >
              I'm a recruiter
            </button>
          </motion.div>

          {stats && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="mt-14 flex flex-wrap gap-x-10 gap-y-4"
            >
              {[
                { label: "Certificates issued", value: stats.certificatesIssued },
                { label: "Times checked", value: stats.verificationsPerformed },
                { label: "Checks in last 30 days", value: stats.verificationsLast30Days },
              ].map((s) => (
                <div key={s.label}>
                  <p className="font-display text-3xl font-semibold">{s.value.toLocaleString()}</p>
                  <p className="mt-0.5 text-xs text-ink-faint">{s.label}</p>
                </div>
              ))}
            </motion.div>
          )}
        </div>

        <HeroVisual />
      </section>

      {/* How it works */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        className="mx-auto max-w-7xl px-6 pb-24 lg:px-10"
      >
        <p className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase">How it works</p>
        <h2 className="font-display mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
          From issued to independently verified, in four steps.
        </h2>
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS.map((s) => (
            <div key={s.step}>
              <p className="font-display text-2xl font-semibold" style={{ color: "var(--accent)" }}>{s.step}</p>
              <p className="font-display mt-3 text-lg font-medium">{s.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </motion.section>

      {/* Features */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        className="mx-auto max-w-7xl px-6 pb-24 lg:px-10"
      >
        <p className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase">Why BlockCred</p>
        <h2 className="font-display mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Built so trust doesn't depend on taking our word for it.
        </h2>
        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border p-6"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <p className="font-display text-lg font-medium">{f.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </motion.section>

      <ComparisonSection />

      {/* W3C / integration pitch */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        className="mx-auto max-w-7xl px-6 pb-24 lg:px-10"
      >
        <div
          className="grid gap-8 rounded-2xl border p-8 sm:p-10 lg:grid-cols-[1fr_auto]"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <div>
            <p className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase">Built on open standards</p>
            <h2 className="font-display mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Connects to what you already run.
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-muted">
              BlockCred doesn't ask an institution to rip out its existing student
              information system or ERP. Your software can talk to BlockCred directly
              using <strong style={{ color: "var(--ink)" }}>W3C Verifiable Credentials
              (VC)</strong> and <strong style={{ color: "var(--ink)" }}>Verifiable
              Presentations (VP)</strong> — an open, internationally recognized standard
              (W3C is the organization that sets the rules the web itself runs on) for
              sharing a digital certificate in a way any system can check instantly,
              instead of a one-off format only BlockCred understands.
            </p>
            <p className="mt-3 max-w-xl text-xs text-ink-faint">
              In short: a VC is the certificate in that standard digital form; a VP is a
              controlled way of sharing part of it with a specific requester, like your
              ERP or an ATS, without handing over everything.
            </p>
            <Link
              to="/dev-info"
              className="mt-5 inline-block text-sm font-medium text-accent underline underline-offset-4"
            >
              See the full technical reference →
            </Link>
          </div>
          <div className="flex flex-col justify-center gap-2 font-mono text-xs" style={{ color: "var(--accent)" }}>
            {["Read certificate status", "Request a Verifiable Credential", "Request a Verifiable Presentation", "Request a zero-knowledge proof"].map((s) => (
              <span key={s} className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-strong)" }}>
                {s}
              </span>
            ))}
          </div>
        </div>
      </motion.section>

      <AudienceSection onOpenInfo={setInfoRole} />

      {/* Final CTA strip */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        className="mx-auto max-w-7xl px-6 pb-28 lg:px-10"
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

      <footer className="border-t px-6 py-14 lg:px-10" style={{ borderColor: "var(--border)" }}>
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-10 sm:flex-row">
          <div>
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="" className="h-7 w-7" />
              <span className="font-brand text-xl leading-none">BlockCred</span>
            </div>
            <p className="mt-3 max-w-xs text-xs text-ink-faint">
              Certificates people can actually trust — issued, sealed, and independently
              checkable, without depending on any one party's word.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-12 gap-y-6">
            <div>
              <p className="text-xs font-semibold tracking-wide text-ink uppercase">Quick links</p>
              <ul className="mt-3 flex flex-col gap-2">
                {FOOTER_LINKS.map((l) => (
                  <li key={l.to}>
                    <Link to={l.to} className="text-xs text-ink-faint hover:text-accent">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-12 max-w-7xl">
          <DeveloperCredit />
        </div>
      </footer>

      <RoleInfoModal role={infoRole} onClose={() => setInfoRole(null)} />
    </div>
  );
}
