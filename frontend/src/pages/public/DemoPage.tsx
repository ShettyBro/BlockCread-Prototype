/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { SiteHeader } from "../../components/SiteHeader";
import { AmbientGlow } from "../../components/AmbientGlow";
import { CopyableValue } from "../../components/CopyableValue";
import { DeveloperCredit } from "../../components/DeveloperCredit";

const PASSWORD = "DemoPitch@2026!";

type Role = {
  id: string;
  name: string;
  who: string;
  what: string;
  loginId: string;
  loginPath: string;
  loginLabel: string;
};

const ROLES: Role[] = [
  {
    id: "institution",
    name: "Institution",
    who: "Nexora Institute of Technology",
    what: "Issues certificates, manages students and staff.",
    loginId: "nex3057@blockcred.in",
    loginPath: "/institution/login",
    loginLabel: "Log in as Institution",
  },
  {
    id: "student",
    name: "Student",
    who: "Aditya Rao, CGPA 9.2",
    what: "Holds a real certificate. Already proved his CGPA to a recruiter without revealing the exact number.",
    loginId: "aditya.rao.demo@blockcred-demo.in",
    loginPath: "/student/login",
    loginLabel: "Log in as Student",
  },
  {
    id: "recruiter",
    name: "Recruiter",
    who: "Vantek Solutions",
    what: "Posted a job needing CGPA 7.5+. The platform already checked who qualifies.",
    loginId: "hr.van5744@blockcred.in",
    loginPath: "/recruiter/login",
    loginLabel: "Log in as Recruiter",
  },
];

const CERTIFICATES = [
  { name: "Aditya Rao", cgpa: 9.2, id: "HWDGSuUGMN" },
  { name: "Priya Nair", cgpa: 8.7, id: "qDtak5WGkb" },
  { name: "Rohan Mehta", cgpa: 8.3, id: "6vGV8YxyVu" },
  { name: "Divya Iyer", cgpa: 8.9, id: "MKm9TEDGsc" },
  { name: "Ananya Bhat", cgpa: 9.0, id: "nqDU3SZB0g" },
  { name: "Meera Pillai", cgpa: 8.1, id: "d8txJhBlsf" },
];

const REASONS = [
  {
    stat: "29.6%",
    label: "of job candidates",
    body: "admit to lying about a college degree on their resume, according to 2025 research. Employers have no fast way to check.",
  },
  {
    stat: "71%",
    label: "of HR teams",
    body: "have caught a fake or misleading candidate detail, but only 1 in 5 feel confident they'd actually spot one.",
  },
  {
    stat: "2017",
    label: "MIT started this",
    body: "MIT began issuing blockchain-verified diplomas in 2017. Carnegie Mellon and other universities have since done the same. This is a proven idea, not a novelty.",
  },
];

type Phase = {
  tag: string;
  time: string;
  title: string;
  body: string;
  items: string[];
  active?: boolean;
};

const PHASES: Phase[] = [
  {
    tag: "Phase 0",
    time: "0-3 months",
    title: "Get it ready for a real university",
    body: "The product works. This phase is about proving it's safe enough for a real institution to trust with real student data.",
    items: [
      "An independent security firm checks the whole system for weaknesses",
      "Automated testing, so every future change is checked before it ships",
      "Move from a test blockchain to a real one",
      "Real privacy policy and legal paperwork, not placeholders",
    ],
    active: true,
  },
  {
    tag: "Phase 1",
    time: "3-6 months",
    title: "One real university, using it for real",
    body: "Not a demo this time. One institution, actually issuing certificates to actual graduating students.",
    items: [
      "A committed pilot partner, even if just one department",
      "Real staff and student feedback, not assumptions",
      "The first real reference customer for every conversation after this",
    ],
  },
  {
    tag: "Phase 2",
    time: "6-12 months",
    title: "Prove it works twice more",
    body: "One customer could be luck. Three is a pattern. This is where it becomes a repeatable business, not a one-off project.",
    items: [
      "A second and third paying institution, sold using the first as proof",
      "The first hire, focused on keeping the system secure and reliable",
      "A support process that doesn't depend on one person answering everything",
    ],
  },
  {
    tag: "Phase 3",
    time: "12 months+",
    title: "Built to not fall over",
    body: "Once there's real demand, the system needs to handle real scale without a single point of failure.",
    items: [
      "Redundant infrastructure, so no single server going down takes the platform with it",
      "A formal uptime commitment institutions can actually rely on",
      "Growth beyond the first region and the first type of institution",
    ],
  },
];

export default function DemoPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <AmbientGlow />
      <SiteHeader />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-6 pt-20 pb-14 lg:px-10">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase"
        >
          Live demo
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="font-display mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl"
        >
          Don't take our word for it. Log in and check yourself.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
          className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted"
        >
          Everything below is real: real accounts, real certificates, a real
          proof already generated. No institution is using this yet. That's
          exactly what the roadmap further down is for.
        </motion.p>
      </section>

      {/* Why this matters */}
      <section className="mx-auto max-w-5xl px-6 pb-16 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="mb-6"
        >
          <p className="font-display text-xl font-semibold sm:text-2xl">Why this matters</p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Certificate fraud isn't rare, and checking a candidate's real
            education is slow. Both are solvable with the same idea.
          </p>
        </motion.div>
        <div className="grid gap-4 sm:grid-cols-3">
          {REASONS.map((r, i) => (
            <motion.div
              key={r.stat}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ delay: i * 0.06 }}
              className="rounded-2xl border p-5"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <p className="font-display text-3xl font-semibold" style={{ color: "var(--accent)" }}>{r.stat}</p>
              <p className="mt-1 text-xs font-semibold tracking-wide text-ink-faint uppercase">{r.label}</p>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">{r.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Try it yourself */}
      <section className="mx-auto max-w-5xl px-6 pb-16 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="mb-6"
        >
          <p className="font-display text-xl font-semibold sm:text-2xl">Try it yourself</p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Three real accounts, already set up. Pick one, log in, look around.
          </p>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-3">
          {ROLES.map((role, i) => (
            <motion.div
              key={role.id}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ delay: i * 0.06 }}
              className="flex flex-col rounded-2xl border p-5"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <p className="font-display text-base font-semibold">{role.name}</p>
              <p className="mt-1 text-xs font-medium" style={{ color: "var(--accent)" }}>{role.who}</p>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">{role.what}</p>

              <div className="mt-4 flex flex-col gap-1.5 rounded-lg border p-3" style={{ borderColor: "var(--border)", background: "var(--surface-raised)" }}>
                <CopyableValue label="Login" value={role.loginId} />
                <CopyableValue label="Password" value={PASSWORD} />
              </div>

              <Link
                to={role.loginPath}
                className="mt-4 inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-center text-sm font-medium tracking-tight transition-[filter] hover:brightness-110 active:scale-[0.98]"
                style={{
                  background: "linear-gradient(to bottom, color-mix(in srgb, var(--accent) 88%, white), var(--accent))",
                  color: "#ffffff",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25)",
                }}
              >
                {role.loginLabel}
              </Link>
            </motion.div>
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="mt-4 rounded-2xl border p-5"
          style={{ borderColor: "var(--gold)", background: "var(--surface)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold" style={{ color: "var(--gold)" }}>
              Or skip the login. Verify a real certificate, no account needed.
            </p>
            <span className="text-xs text-ink-faint">10 issued</span>
          </div>
          <div className="mt-4 overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
            <table className="w-full min-w-[420px] border-collapse text-sm">
              <thead>
                <tr style={{ background: "var(--surface-raised)" }}>
                  <th className="px-3.5 py-2.5 text-left text-xs font-semibold tracking-wide text-ink-faint uppercase">Student</th>
                  <th className="px-3.5 py-2.5 text-left text-xs font-semibold tracking-wide text-ink-faint uppercase">CGPA</th>
                  <th className="px-3.5 py-2.5 text-left text-xs font-semibold tracking-wide text-ink-faint uppercase">Certificate ID</th>
                  <th className="px-3.5 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {CERTIFICATES.map((c, i) => (
                  <tr
                    key={c.id}
                    style={{ borderTop: i === 0 ? "none" : "1px solid var(--border)" }}
                  >
                    <td className="px-3.5 py-2.5 font-medium">{c.name}</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-ink-muted">{c.cgpa}</td>
                    <td className="px-3.5 py-2.5 font-mono text-xs" style={{ color: "var(--gold)" }}>{c.id}</td>
                    <td className="px-3.5 py-2.5 text-right">
                      <Link
                        to={`/verify/${c.id}`}
                        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-surface-raised"
                        style={{ borderColor: "var(--border-strong)" }}
                      >
                        Verify
                        <svg width="11" height="11" viewBox="0 0 16 16" fill="none"><path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      </section>

      {/* Roadmap */}
      <section className="mx-auto max-w-5xl px-6 pb-16 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="mb-8"
        >
          <p className="font-display text-xl font-semibold sm:text-2xl">Where this goes next</p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            The technology already works. This is the plan for turning it into
            something a real university's IT and legal teams would actually approve.
          </p>
        </motion.div>

        <div className="relative pl-8 sm:pl-10">
          <div
            className="absolute top-1.5 bottom-1.5 left-[13px] w-0.5 sm:left-[15px]"
            style={{ background: "linear-gradient(var(--accent), var(--border))" }}
          />
          <div className="flex flex-col gap-9">
            {PHASES.map((phase, i) => (
              <motion.div
                key={phase.tag}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ delay: i * 0.05 }}
                className="relative"
              >
                <span
                  className="absolute top-0.5 -left-8 flex h-6 w-6 items-center justify-center rounded-full border-2 sm:-left-10"
                  style={{
                    borderColor: phase.active ? "var(--accent)" : "var(--border-strong)",
                    background: phase.active ? "color-mix(in srgb, var(--accent) 16%, var(--surface))" : "var(--surface)",
                  }}
                >
                  {phase.active && <span className="h-2 w-2 rounded-full" style={{ background: "var(--accent)" }} />}
                </span>
                <p className="text-xs font-semibold tracking-wide text-ink-faint uppercase">
                  {phase.tag} <span className="font-mono normal-case" style={{ color: "var(--accent)" }}>· {phase.time}</span>
                </p>
                <p className="font-display mt-1 text-lg font-semibold sm:text-xl">{phase.title}</p>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ink-muted">{phase.body}</p>
                <ul className="mt-2.5 flex flex-col gap-1.5">
                  {phase.items.map((item) => (
                    <li key={item} className="relative pl-4 text-sm leading-relaxed text-ink-muted">
                      <span className="absolute top-2 left-0 h-1 w-1 rounded-full" style={{ background: "var(--ink-faint)" }} />
                      {item}
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border sm:grid-cols-4"
          style={{ borderColor: "var(--border)", background: "var(--border)" }}
        >
          {[
            { n: "64", l: "API endpoints, all live" },
            { n: "10", l: "Real certificates issued for this demo" },
            { n: "6.3s", l: "To generate one privacy-preserving proof" },
            { n: "~$300", l: "Estimated monthly cost to reach a pilot" },
          ].map((s) => (
            <div key={s.l} className="p-4" style={{ background: "var(--surface)" }}>
              <p className="font-mono text-2xl font-semibold tabular-nums">{s.n}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{s.l}</p>
            </div>
          ))}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="mt-6 rounded-2xl border p-5 text-sm leading-relaxed text-ink-muted"
          style={{ borderColor: "var(--border)", background: "var(--surface-raised)" }}
        >
          <strong style={{ color: "var(--ink)" }}>Said plainly:</strong> no real
          institution runs this yet. What exists is a fully working product,
          tested live against real infrastructure, not a mockup. The roadmap
          above is what closes the gap between "it works" and "a university
          trusts it with real students."
        </motion.div>
      </section>

      <footer className="flex flex-col items-center gap-2 border-t px-6 py-10 text-center" style={{ borderColor: "var(--border)" }}>
        <p className="text-xs text-ink-faint">BlockCred — certificates people can trust.</p>
        <DeveloperCredit />
      </footer>
    </div>
  );
}
