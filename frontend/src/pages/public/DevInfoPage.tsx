/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useRef, useState } from "react";
import { motion } from "motion/react";
import { SiteHeader } from "../../components/SiteHeader";
import { AmbientGlow } from "../../components/AmbientGlow";
import { FlowDiagram, type FlowStep } from "../../components/devinfo/FlowDiagram";
import { TreeDiagram } from "../../components/devinfo/TreeDiagram";
import { DeveloperCredit } from "../../components/DeveloperCredit";

type ModuleId = "issuance" | "verification" | "zkp" | "vcvp" | "partners" | "roles";

const MODULES: { id: ModuleId; label: string }[] = [
  { id: "issuance", label: "Certificate Issuance" },
  { id: "verification", label: "Verification Engine" },
  { id: "zkp", label: "Zero-Knowledge Proofs" },
  { id: "vcvp", label: "Verifiable Credentials" },
  { id: "partners", label: "W3C & API Partners" },
  { id: "roles", label: "Role Workflows" },
];

// Models partner integration as an actual walkthrough rather than the internal
// service-call sequence: this is the "how does a real ERP/SIS/ATS connect" story.
const PARTNER_STEPS: FlowStep[] = [
  { label: "A partner application wants access", detail: "An institution's ERP or student information system, or a recruiter's ATS, wants to pull certificate data automatically instead of a person doing it by hand." },
  { label: "The platform admin creates an API client", detail: "BlockCred's admin issues a client ID and secret for that partner, and grants only the specific scopes it actually needs — nothing more." },
  { label: "The partner authenticates on every request", detail: "The client ID and secret travel with each call; BlockCred confirms the partner and checks which scopes it's actually been granted." },
  { label: "The partner calls one of four endpoints", detail: "Certificate status, a Verifiable Credential, a Verifiable Presentation, or a zero-knowledge proof — each gated behind its own required scope." },
  { label: "Current status is always re-checked", detail: "Even a fast, cached result is never handed back without checking the certificate's current status first — a revoked certificate never looks valid, cache or not." },
  { label: "Only the permitted data comes back", detail: "A partner scoped for a subset of fields gets exactly that subset — never the full academic record." },
];

// Mirrors the exact stage order used for certificate issuance.
const ISSUANCE_STEPS: FlowStep[] = [
  { label: "Register student", detail: "Institution creates a student account with a globally unique login ID." },
  { label: "Create academic record", detail: "Qualification, course, CGPA, semester, backlog count — the source data a certificate will snapshot." },
  { label: "Select certificate template", detail: "A field-mapped design: fixed dimensions, a bound QR/certificate-ID region, and either manual or data-bound text fields." },
  { label: "Create credential snapshot", detail: "An immutable copy of the academic data at the moment of issuance — later record edits never retroactively change an issued certificate." },
  { label: "Generate certificate ID", detail: "A 10-character identifier, the only thing a verifier needs to check the certificate." },
  { label: "Generate QR code", detail: "Encodes the public verification URL for that certificate ID." },
  { label: "Render final PDF + verification WebP", detail: "PDF is the canonical artifact; WebP is a lightweight preview image used only for display." },
  { label: "Canonicalize + hash", detail: "The credential JSON is canonicalized (JCS / RFC 8785), then hashed.", mono: "credential_hash = SHA256(JCS(credential))" },
  { label: "Sign with the institution's key", detail: "Deterministic ECDSA over the 32-byte hash, stored as raw r‖s — no DER wrapper.", mono: "signature = ECDSA-P256(credential_hash) → 64 bytes" },
  { label: "Upload artifacts", detail: "Canonical PDF goes to IPFS/Filebase; the WebP preview and other generated assets go to S3-compatible object storage." },
  { label: "Anchor on-chain", detail: "Single issuance anchors the certificate hash directly; bulk issuance batches many certificates into one Merkle root (see below) before anchoring." },
  { label: "Mark ISSUED, then self-verify", detail: "The certificate immediately runs through the same verification engine every external check uses — only after that passes does it become VALID." },
];

// The exact, shared 13-step sequence every verification surface calls.
const VERIFICATION_STEPS: FlowStep[] = [
  { label: "Validate ID format", detail: "The 10-character certificate ID must be structurally valid before anything else runs." },
  { label: "Resolve certificate", detail: "Look up the certificate record by ID." },
  { label: "Load current version", detail: "Certificates are versioned; verification always checks the current version." },
  { label: "Reconstruct canonical credential", detail: "Rebuild the exact JSON structure that was originally hashed." },
  { label: "Apply the recorded cryptographic profile", detail: "A certificate is verified against the algorithm profile it was issued under, never today's default — old certificates stay verifiable even if the default changes later." },
  { label: "Recompute credential_hash", detail: "Independently re-derive the hash from the reconstructed credential." },
  { label: "Verify the ECDSA signature", detail: "Confirm the institution's signature over that recomputed hash." },
  { label: "Resolve the canonical PDF artifact", detail: "Locate the stored artifact this certificate corresponds to." },
  { label: "Recompute the artifact hash", detail: "Confirm the stored PDF itself hasn't changed since issuance." },
  { label: "Verify the blockchain anchor", detail: "Confirm the certificate's hash matches what was actually written on-chain." },
  { label: "Verify Merkle proof (if bulk)", detail: "For batch-issued certificates, walk the Merkle proof up to the anchored root." },
  { label: "Check current status", detail: "A cryptographically authentic certificate can still be REVOKED — status is checked fresh, never served from a stale cache." },
  { label: "Return one standardized result", detail: "Every surface — public page, student portal, recruiter, partner API — gets the same result shape." },
];

const STATUS_TAXONOMY = [
  { status: "VALID", meaning: "Every check passed. This is a real, currently-valid certificate." },
  { status: "REVOKED", meaning: "Cryptographically authentic, but the issuing institution has since revoked it." },
  { status: "NOT_FOUND", meaning: "No certificate exists with that ID." },
  { status: "MALFORMED_ID", meaning: "The ID doesn't match the expected format — never reached a lookup." },
  { status: "TAMPERED", meaning: "The hash or signature doesn't match what's on record — something was altered." },
  { status: "BLOCKCHAIN_UNCONFIRMED", meaning: "Signed and hashed correctly, but the on-chain anchor hasn't confirmed yet." },
  { status: "STORAGE_UNAVAILABLE", meaning: "The cryptographic chain checked out, but the display artifact couldn't be fetched." },
  { status: "VERIFICATION_UNAVAILABLE", meaning: "A transient failure prevented verification from completing at all." },
  { status: "INTERNAL_ERROR", meaning: "An unexpected server-side failure — never presented as a verdict on the certificate itself." },
];

const CIRCUITS = [
  {
    name: "CGPA_AT_LEAST",
    proves: "CGPA is at or above a stated threshold",
    witness: ["credential_binding_field", "cgpa_scaled", "salt"],
    public: ["claim_commitment", "threshold_scaled", "credential_binding_field"],
  },
  {
    name: "QUALIFICATION_MATCH",
    proves: "The qualification matches a specific expected value",
    witness: ["credential_binding_field", "qualification_id_field", "salt"],
    public: ["claim_commitment", "expected_qualification_id_field", "credential_binding_field"],
  },
  {
    name: "ACADEMIC_ELIGIBILITY",
    proves: "Qualification + CGPA + backlogs + graduation year all satisfy a combined rule in one proof",
    witness: ["credential_binding_field", "encoded academic fields", "salt"],
    public: ["claim_commitment", "expected thresholds", "credential_binding_field"],
  },
  {
    name: "BACKLOGS_AT_MOST",
    proves: "Backlog count is at or below a stated maximum",
    witness: ["credential_binding_field", "backlogs", "salt"],
    public: ["claim_commitment", "maximum_backlogs", "credential_binding_field"],
  },
  {
    name: "SEMESTER_AT_LEAST",
    proves: "Current semester is at or beyond a stated minimum",
    witness: ["credential_binding_field", "semester", "salt"],
    public: ["claim_commitment", "minimum_semester", "credential_binding_field"],
  },
];

const VCVP_STEPS: FlowStep[] = [
  { label: "Partner application", detail: "An authorized third-party system, not a browser session." },
  { label: "Authenticate", detail: "Client ID + client secret, issued and rotatable by the platform admin." },
  { label: "Check scope/permission", detail: "Every partner has an explicit, limited scope — VC access does not imply VP access, or vice versa." },
  { label: "Check current credential status", detail: "Same rule as public verification: a cached result is never returned without re-checking current status first." },
  { label: "Handle the VC or VP request", detail: "The API decides which is appropriate for the requested operation." },
  { label: "Generate or reuse a private cache entry", detail: "A short-lived cache avoids re-signing identical requests, but only after the status check above." },
  { label: "Return only the permitted claims", detail: "A partner scoped to a subset of fields receives exactly that subset — never the full record." },
];

export default function DevInfoPage() {
  const [active, setActive] = useState<ModuleId>("issuance");
  // A plain (non-sticky) sentinel placed immediately before the sticky tab bar. Reading
  // getBoundingClientRect on the tab bar itself doesn't work for this: once it's stuck,
  // a position: sticky element always reports its stuck viewport offset (73px) rather
  // than its real document position, so the computed scroll target ended up almost equal
  // to the current scroll position, a barely-perceptible nudge instead of a real jump.
  // A normal block element right before it has no such quirk.
  const anchorRef = useRef<HTMLDivElement>(null);

  // Switching modules while scrolled deep into the previous one left the new module's
  // content wherever the scroll position already was, sometimes past its own end, so
  // this jumps back to the top of that module's section, just below the sticky bars,
  // whenever a tab is actually clicked. This used to live in a useEffect keyed on
  // active, guarded by a "skip the first run" ref, but React StrictMode deliberately
  // double-invokes effects in development, and that guard only protects the first of
  // the two invocations: the second one saw the guard already spent and fired the
  // scroll on every mount, not just real tab switches. A plain click handler isn't
  // subject to StrictMode's replay, so it can't have this problem.
  function selectModule(id: ModuleId) {
    setActive(id);
    if (!anchorRef.current) return;
    const top = anchorRef.current.getBoundingClientRect().top + window.scrollY - 73;
    window.scrollTo({ top, behavior: "smooth" });
  }

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <AmbientGlow />
      <SiteHeader />

      <section className="mx-auto max-w-7xl px-6 pt-20 pb-10 lg:px-10">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-[11px] font-semibold tracking-[0.3em] text-accent uppercase"
        >
          Technical reference
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="font-display mt-4 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl"
        >
          How BlockCred actually works
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
          className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted"
        >
          A system-level reference for engineers, technical evaluators, and anyone who
          wants the actual mechanics rather than the pitch — exact pipelines, exact
          cryptography, exact circuit contracts, sourced directly from the product
          specification this system is built against.
        </motion.p>
      </section>

      <div ref={anchorRef} />
      <div
        className="sticky top-[73px] z-20 border-y backdrop-blur"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="mx-auto max-w-7xl px-6 py-3 lg:px-10">
          <div className="inline-flex w-full gap-0.5 overflow-x-auto sm:w-auto">
            {MODULES.map((m) => (
              <button
                key={m.id}
                onClick={() => selectModule(m.id)}
                className="relative shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors"
                style={{ color: active === m.id ? "var(--ink)" : "var(--ink-muted)" }}
              >
                {active === m.id && (
                  <motion.span
                    layoutId="module-tab-bg"
                    className="absolute inset-0 rounded-lg shadow-sm"
                    style={{ background: "var(--surface)", border: "1px solid var(--border-strong)" }}
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                  />
                )}
                <span className="relative z-10">{m.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="mx-auto max-w-5xl px-6 py-16 lg:px-10">
        {active === "issuance" && (
          <motion.div key="issuance" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <ModuleHeader
              title="Certificate Issuance"
              body="Every certificate goes through the same deterministic pipeline, from a raw academic record to a signed, on-chain-anchored artifact. Nothing about a certificate's identity or content is decided after this pipeline runs."
            />
            <FlowDiagram steps={ISSUANCE_STEPS} />

            <div className="mt-16 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <p className="font-display text-lg font-medium">Bulk issuance and Merkle batching</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Anchoring every certificate in a large batch individually would mean one
                blockchain transaction per certificate. Instead, bulk issuance hashes every
                certificate in the batch, builds a Merkle tree over those hashes, and
                anchors only the resulting root — one transaction covers the whole batch.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-xs" style={{ color: "var(--accent)" }}>
                <Pill>certificate hashes</Pill>
                <Arrow />
                <Pill>Merkle tree</Pill>
                <Arrow />
                <Pill>Merkle root</Pill>
                <Arrow />
                <Pill gold>Polygon transaction</Pill>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                Each certificate keeps its own leaf hash, leaf index, and Merkle proof —
                enough to independently reconstruct a path from that one certificate's hash
                up to the anchored root, without needing the rest of the batch.
              </p>
            </div>
          </motion.div>
        )}

        {active === "verification" && (
          <motion.div key="verification" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <ModuleHeader
              title="Verification Engine"
              body="One verification service backs every surface in the system — the public page, the student and recruiter portals, the partner API, and even a certificate's own self-check immediately after issuance. There is no separate, lighter-weight verification path anywhere."
            />
            <FlowDiagram steps={VERIFICATION_STEPS} />

            <div className="mt-16">
              <p className="font-display text-lg font-medium">The complete result taxonomy</p>
              <p className="mt-2 text-sm text-ink-muted">
                Every verification attempt resolves to exactly one of nine states — never a
                partial or ambiguous result.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {STATUS_TAXONOMY.map((s) => (
                  <div key={s.status} className="rounded-xl border p-3.5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                    <p className="font-mono text-xs font-semibold" style={{ color: s.status === "VALID" ? "var(--success)" : s.status === "REVOKED" || s.status === "TAMPERED" ? "var(--danger)" : "var(--accent)" }}>
                      {s.status}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">{s.meaning}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              <FormulaCard title="Credential hashing" formula="credential_hash = SHA256(JCS(credential))" note="RFC 8785 JSON Canonicalization Scheme, so the same logical credential always hashes identically regardless of key order." />
              <FormulaCard title="Signature scheme" formula="ECDSA P-256, deterministic RFC 6979" note="Stored as raw r‖s — exactly 64 bytes, no DER wrapper. Encoding is fixed and labeled RAW_RS_64." />
            </div>
          </motion.div>
        )}

        {active === "zkp" && (
          <motion.div key="zkp" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <ModuleHeader
              title="Zero-Knowledge Proofs"
              body="A student can prove a specific fact about their record — a CGPA threshold, a matching qualification, a combined eligibility rule — without revealing the underlying value to anyone, including the platform itself at proof-generation time."
            />
            <div className="flex flex-wrap gap-2">
              {["Circom 2", "snarkjs", "PLONK", "BN254", "Poseidon"].map((t) => (
                <span key={t} className="rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: "var(--gold)", color: "var(--gold)" }}>
                  {t}
                </span>
              ))}
            </div>

            <div className="mt-8 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <p className="font-display text-base font-medium">Claim commitment</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                At issuance time, every ZKP-eligible field gets committed — a one-way binding
                to its real value that reveals nothing on its own, but that a later proof can
                be checked against.
              </p>
              <pre className="mt-4 overflow-x-auto rounded-lg border p-4 font-mono text-xs" style={{ borderColor: "var(--border)", background: "var(--bg)", color: "var(--accent)" }}>
{`credential_binding_field = SHA256("<certificate_id>:<version_number>")   (reduced into the BN254 field)

claim_commitment = Poseidon(
    DOMAIN_SEPARATOR,       // fixed per claim type — CGPA, backlogs, qualification, ...
    CLAIM_VALUE,            // the real value, encoded as a field element
    CREDENTIAL_BINDING_FIELD,
    RANDOM_SALT             // 256-bit, stored only encrypted
)`}
              </pre>
              <p className="mt-3 text-xs text-ink-faint">
                The private witness (the real value and its salt) never leaves the process
                generating the proof. Only the commitment, the public statement, and the
                resulting proof are ever returned to a requester.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {CIRCUITS.map((c) => (
                <div key={c.name} className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                  <p className="font-mono text-sm font-semibold" style={{ color: "var(--accent)" }}>{c.name}</p>
                  <p className="mt-1.5 text-xs text-ink-muted">{c.proves}</p>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <p className="font-medium text-ink-faint uppercase">Private witness</p>
                      <ul className="mt-1 flex flex-col gap-0.5 font-mono text-ink-muted">
                        {c.witness.map((w) => <li key={w}>{w}</li>)}
                      </ul>
                    </div>
                    <div>
                      <p className="font-medium text-ink-faint uppercase">Public inputs</p>
                      <ul className="mt-1 flex flex-col gap-0.5 font-mono text-ink-muted">
                        {c.public.map((p) => <li key={p}>{p}</li>)}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {active === "vcvp" && (
          <motion.div key="vcvp" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <ModuleHeader
              title="Verifiable Credentials & Presentations"
              body="W3C-standard VC/VP is the machine-to-machine interoperability layer, used by authorized partner applications rather than the normal student-facing UI — a student never has to interact with raw VC/VP JSON."
            />

            <div className="mb-10 rounded-xl border p-4 text-sm leading-relaxed text-ink-muted" style={{ borderColor: "var(--border)", background: "var(--surface-raised)" }}>
              <strong style={{ color: "var(--ink)" }}>In plain terms:</strong> W3C (the
              World Wide Web Consortium) is the organization that sets the open standards
              the web itself runs on. A <strong style={{ color: "var(--ink)" }}>Verifiable
              Credential (VC)</strong> is a certificate in that standard digital form —
              any system built to the same standard can read and check it, not just
              BlockCred. A <strong style={{ color: "var(--ink)" }}>Verifiable
              Presentation (VP)</strong> is a controlled way of sharing part of that
              credential with one specific requester, without handing over everything.
            </div>

            <FlowDiagram steps={VCVP_STEPS} />

            <div className="mt-16 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <p className="font-display text-sm font-semibold">Verifiable Credential (VC)</p>
                <p className="mt-1.5 text-xs text-ink-muted">The machine-readable credential as issued by the institution.</p>
              </div>
              <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <p className="font-display text-sm font-semibold">Verifiable Presentation (VP)</p>
                <p className="mt-1.5 text-xs text-ink-muted">A presentation of credential information to a specific verifier.</p>
              </div>
            </div>
            <p className="mt-4 text-xs text-ink-faint">
              Permissions are explicit and non-overlapping: a partner scoped only for VC
              access has its VP requests rejected outright, not silently downgraded.
            </p>
          </motion.div>
        )}

        {active === "partners" && (
          <motion.div key="partners" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <ModuleHeader
              title="W3C & API Partners"
              body="How an outside system — an institution's ERP or student information system, or a recruiter's applicant tracking system — actually connects to BlockCred and pulls certificate data automatically."
            />

            <div className="mb-10 rounded-xl border p-4 text-sm leading-relaxed text-ink-muted" style={{ borderColor: "var(--border)", background: "var(--surface-raised)" }}>
              <strong style={{ color: "var(--ink)" }}>In plain terms:</strong> "W3C" is
              just the standards body — think of it as the rulebook everyone building on
              the web agrees to follow. A "partner" here means a piece of software, not
              a person: an institution's existing student record system, or a
              recruiter's hiring software, calling BlockCred directly instead of a human
              copying data between two systems by hand.
            </div>

            <FlowDiagram steps={PARTNER_STEPS} />

            <div className="mt-16 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <p className="font-display text-base font-medium">The real API surface</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Four endpoints, each gated behind its own required scope — an API client
                is issued exactly the scopes it needs, nothing more. Client credentials
                (and their scopes) are created and rotated from the platform admin panel.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {[
                  { route: "POST /api/v1/partner/verification", scope: "READ_CERTIFICATE_STATUS", does: "Checks a certificate's current status" },
                  { route: "POST /api/v1/partner/vc", scope: "REQUEST_VERIFIABLE_CREDENTIAL", does: "Returns the certificate as a W3C Verifiable Credential" },
                  { route: "POST /api/v1/partner/vp", scope: "REQUEST_VERIFIABLE_PRESENTATION", does: "Returns a scoped-down Verifiable Presentation" },
                  { route: "POST /api/v1/partner/zkp", scope: "REQUEST_ZKP_PROOF", does: "Requests a zero-knowledge proof of a single fact" },
                ].map((r) => (
                  <div key={r.route} className="rounded-lg border p-3 font-mono text-[11px]" style={{ borderColor: "var(--border)", background: "var(--surface-raised)" }}>
                    <p style={{ color: "var(--accent)" }}>{r.route}</p>
                    <p className="mt-1 text-ink-faint">requires scope: {r.scope}</p>
                    <p className="mt-1 text-ink-muted">{r.does}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-ink-faint">
                This is the same layer an institution's existing ERP or student
                information system integrates through — no separate data feed, no manual
                re-entry. There is no list-all-partners endpoint and no way for a partner
                to browse students; every request is for one specific certificate or
                student, and only ever returns what that partner's scopes allow.
              </p>
            </div>
          </motion.div>
        )}

        {active === "roles" && (
          <motion.div key="roles" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <ModuleHeader
              title="Role Workflows"
              body="Every certificate's life touches three roles in the same order: an institution issues it, a student controls it, a recruiter requests access to part of it. No role can skip or bypass another."
            />

            <div className="mt-10">
              <TreeDiagram
              data={{
                root: {
                  label: "Institution",
                  detail: "Issues certificates and manages students/academic records — through its Admin, Academic Manager, and Placement Officer staff roles",
                },
                branches: [
                  {
                    label: "Student",
                    detail: "Owns and controls every certificate issued to them",
                    leaves: [
                      "Views every certificate issued to them, watermarked, never a downloadable original",
                      "Approves or rejects a recruiter's request field by field — never an all-or-nothing choice",
                      "Can share a zero-knowledge proof instead of the raw value",
                    ],
                  },
                  {
                    label: "Recruiter",
                    detail: "Finds eligible candidates and requests only what's needed",
                    leaves: [
                      "Publishes a job posting with explicit eligibility rules (qualification, CGPA, backlogs, ...)",
                      "Sees eligible candidates grouped by institution — never an unfiltered student search",
                      "Requests specific fields or a proof; receives nothing until the student approves",
                    ],
                  },
                ],
              }}
              />
            </div>
          </motion.div>
        )}
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-24 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          className="rounded-2xl border p-8 sm:p-10"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <p className="font-display text-xl font-medium">About this platform</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            BlockCred is a decentralized academic credential platform delivered as a
            multi-tenant SaaS product. It gives institutions a way to issue certificates
            that are independently verifiable without depending on any single database
            an admin could quietly edit, gives students full control over who sees their
            academic record, and gives recruiters a straight, cryptographically-backed
            answer before they make a hiring decision — with the option to accept a
            zero-knowledge proof instead of the raw record when only a single fact
            actually matters.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            Four dedicated portals — Institution, Student, Recruiter, and Platform Admin —
            each expose exactly what that role needs and nothing more, all backed by the
            same single verification engine and the same on-chain trust anchor described
            above.
          </p>
        </motion.div>
      </section>

      <footer className="flex flex-col items-center gap-2 border-t px-6 py-10 text-center" style={{ borderColor: "var(--border)" }}>
        <p className="text-xs text-ink-faint">BlockCred — certificates people can trust.</p>
        <DeveloperCredit />
      </footer>
    </div>
  );
}

function ModuleHeader({ title, body }: { title: string; body: string }) {
  return (
    <div className="mb-10">
      <p className="font-display text-2xl font-semibold tracking-tight">{title}</p>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{body}</p>
    </div>
  );
}

function FormulaCard({ title, formula, note }: { title: string; formula: string; note: string }) {
  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <p className="text-xs font-medium text-ink-faint uppercase">{title}</p>
      <code className="mt-2 block rounded border px-2.5 py-2 font-mono text-xs" style={{ borderColor: "var(--border)", background: "var(--surface-raised)", color: "var(--accent)" }}>
        {formula}
      </code>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">{note}</p>
    </div>
  );
}

function Pill({ children, gold }: { children: React.ReactNode; gold?: boolean }) {
  return (
    <span
      className="rounded-full border px-3 py-1"
      style={{ borderColor: gold ? "var(--gold)" : "var(--border-strong)", color: gold ? "var(--gold)" : "var(--accent)" }}
    >
      {children}
    </span>
  );
}

function Arrow() {
  return <span className="text-ink-faint">→</span>;
}
