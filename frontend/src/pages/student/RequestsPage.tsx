/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { studentApi, type StudentCredentialRequest, type CredentialRequestStatus } from "../../api/student";
import { claimLabel, isProvable, type ClaimKey } from "../../lib/claimCatalog";
import { STUDENT_NAV } from "./nav";

type ClaimMode = "share" | "prove" | "exclude";
type Selection = { modes: Record<string, ClaimMode>; skillsText: string; proofTypes: Set<string> };

const MAX_SKILLS = 3000;

const STATUS_DISPLAY: Record<CredentialRequestStatus, { label: string; bg: string; fg: string }> = {
  PENDING_STUDENT: { label: "Awaiting your response", bg: "var(--accent-soft)", fg: "var(--accent)" },
  APPROVED: { label: "Approved", bg: "var(--success-soft)", fg: "var(--success)" },
  INFORMATION_DELIVERED: { label: "Approved", bg: "var(--success-soft)", fg: "var(--success)" },
  REJECTED: { label: "Declined", bg: "var(--danger-soft)", fg: "var(--danger)" },
  EXPIRED: { label: "Expired", bg: "var(--surface-muted)", fg: "var(--ink-faint)" },
  INFORMATION_EXPIRED: { label: "Information expired", bg: "var(--surface-muted)", fg: "var(--ink-faint)" },
  REVOKED: { label: "Revoked", bg: "var(--danger-soft)", fg: "var(--danger)" },
};

function defaultSelection(req: StudentCredentialRequest): Selection {
  const modes: Record<string, ClaimMode> = {};
  for (const claim of req.requestedClaims) {
    modes[claim] = claim !== "SKILLS" && isProvable(claim) ? "prove" : "share";
  }
  return { modes, skillsText: "", proofTypes: new Set(req.requestedProofs) };
}

export default function RequestsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<StudentCredentialRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; kind: "approve" | "reject" } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // Only available for the duration of this page visit: the backend doesn't persist
  // proof outcomes anywhere they can be looked up again later, only returns them once in
  // the approve response, so this is honestly empty again after a reload rather than
  // silently disappearing without explanation.
  const [zkpResultsByReq, setZkpResultsByReq] = useState<Record<string, { claim: string; satisfied: boolean }[]>>({});

  function reload() {
    setLoading(true);
    studentApi
      .credentialRequests()
      .then((list) => {
        setItems(list);
        setSelections((prev) => {
          const next = { ...prev };
          for (const req of list) {
            if (req.status === "PENDING_STUDENT" && !next[req.id]) {
              next[req.id] = defaultSelection(req);
            }
          }
          return next;
        });
      })
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load requests."))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  function setMode(reqId: string, claim: string, mode: ClaimMode) {
    setSelections((prev) => ({
      ...prev,
      [reqId]: { ...prev[reqId], modes: { ...prev[reqId].modes, [claim]: mode } },
    }));
  }

  function setSkillsText(reqId: string, text: string) {
    setSelections((prev) => ({ ...prev, [reqId]: { ...prev[reqId], skillsText: text.slice(0, MAX_SKILLS) } }));
  }

  function toggleProofType(reqId: string, proofType: string) {
    setSelections((prev) => {
      const set = new Set(prev[reqId].proofTypes);
      if (set.has(proofType)) set.delete(proofType);
      else set.add(proofType);
      return { ...prev, [reqId]: { ...prev[reqId], proofTypes: set } };
    });
  }

  async function doApprove(reqId: string) {
    setBusy(reqId);
    setError(null);
    try {
      const sel = selections[reqId];
      const approvedClaims = Object.entries(sel.modes).filter(([, m]) => m === "share").map(([c]) => c);
      const proveOnlyClaims = Object.entries(sel.modes).filter(([, m]) => m === "prove").map(([c]) => c);
      const res = await studentApi.approveCredentialRequest(reqId, {
        approvedClaims,
        approvedProofs: Array.from(sel.proofTypes),
        proveOnlyClaims,
        skillsText: approvedClaims.includes("SKILLS") ? sel.skillsText.trim() : undefined,
      });
      if (res.zkpResults) {
        setZkpResultsByReq((prev) => ({ ...prev, [reqId]: res.zkpResults! }));
      }
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't approve this request.");
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  }

  async function doReject(reqId: string) {
    setBusy(reqId);
    setError(null);
    try {
      await studentApi.rejectCredentialRequest(reqId, rejectReason.trim() || undefined);
      reload();
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't decline this request.");
    } finally {
      setBusy(null);
      setConfirming(null);
      setRejectReason("");
    }
  }

  const confirmingReq = confirming ? items.find((r) => r.id === confirming.id) : null;
  const confirmingSel = confirming ? selections[confirming.id] : null;

  return (
    <PortalLayout roleLabel="Student" displayName={user?.displayName ?? ""} navItems={STUDENT_NAV} title="Requests">
      <p className="mb-4 text-sm text-ink-muted">
        Recruiters ask for specific details before you share anything. For fields that can be
        proven with a zero-knowledge proof (CGPA, backlogs, semester, domain), you can prove you
        meet their requirement without revealing the exact value — that's the default. You can
        switch any field to share the real value, or leave it out entirely.
      </p>
      {error && <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p>}

      {loading ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-faint">No requests yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((req) => {
            const status = STATUS_DISPLAY[req.status];
            const sel = selections[req.id];
            return (
              <div key={req.id} className="rounded-2xl border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-base">{req.jobTitle ?? "Credential request"}</p>
                    <p className="text-xs text-ink-faint">
                      {req.organizationName}
                      {req.purpose && ` · ${req.purpose}`}
                    </p>
                  </div>
                  <span className="rounded-full px-2.5 py-1 text-[11px] font-medium" style={{ background: status.bg, color: status.fg }}>
                    {status.label}
                  </span>
                </div>

                {req.status === "PENDING_STUDENT" && sel ? (
                  <>
                    <p className="mt-4 text-xs text-ink-faint uppercase">Choose how to respond to each field</p>
                    <div className="mt-2 flex flex-col gap-2">
                      {req.requestedClaims.map((claimKey) => (
                        <ClaimRow
                          key={claimKey}
                          claimKey={claimKey}
                          mode={sel.modes[claimKey]}
                          onChange={(m) => setMode(req.id, claimKey, m)}
                        />
                      ))}
                    </div>

                    {sel.modes.SKILLS === "share" && (
                      <div className="mt-3">
                        <label className="text-xs text-ink-faint">Describe your skills (max {MAX_SKILLS} characters)</label>
                        <textarea
                          value={sel.skillsText}
                          onChange={(e) => setSkillsText(req.id, e.target.value)}
                          rows={4}
                          className="mt-1 w-full rounded-lg border bg-transparent p-2 text-sm"
                          style={{ borderColor: "var(--border-strong)" }}
                        />
                        <p className="mt-1 text-right text-[11px] text-ink-faint">{sel.skillsText.length}/{MAX_SKILLS}</p>
                      </div>
                    )}

                    {req.requestedProofs.length > 0 && (
                      <div className="mt-3">
                        <p className="text-xs text-ink-faint uppercase">Output formats requested</p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          {req.requestedProofs.map((p) => (
                            <label key={p} className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs" style={{ borderColor: "var(--border-strong)" }}>
                              <input type="checkbox" checked={sel.proofTypes.has(p)} onChange={() => toggleProofType(req.id, p)} />
                              {p}
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mt-4 flex gap-3">
                      <Button size="sm" onClick={() => setConfirming({ id: req.id, kind: "approve" })} disabled={busy === req.id}>
                        Review &amp; approve
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirming({ id: req.id, kind: "reject" })} disabled={busy === req.id}>
                        Decline
                      </Button>
                    </div>
                  </>
                ) : req.status === "INFORMATION_DELIVERED" || req.status === "APPROVED" ? (
                  <div className="mt-3 text-xs text-ink-faint">
                    <p>Shared: {req.approvedClaims.length > 0 ? req.approvedClaims.map(claimLabel).join(", ") : "nothing"}</p>
                    {zkpResultsByReq[req.id]?.map((z) => (
                      <p key={z.claim} className="mt-1" style={{ color: z.satisfied ? "var(--success)" : "var(--danger)" }}>
                        {claimLabel(z.claim)}:{" "}
                        {z.satisfied
                          ? "Proof generated — your exact value was not shared."
                          : "Proof could not be generated — the requirement may no longer hold."}
                      </p>
                    ))}
                    {req.respondedAt && <p className="mt-1">Responded {new Date(req.respondedAt).toLocaleString()}</p>}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-ink-faint">
                    {req.respondedAt ? `Responded ${new Date(req.respondedAt).toLocaleDateString()}` : `Expired ${new Date(req.expiresAt).toLocaleDateString()}`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirming && confirmingReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: "color-mix(in srgb, black 60%, transparent)" }}
          onClick={() => (busy ? null : setConfirming(null))}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border p-6"
            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
          >
            {confirming.kind === "approve" && confirmingSel ? (
              <>
                <p className="font-display text-lg">Confirm what you're sharing</p>
                <p className="mt-1 text-xs text-ink-faint">with {confirmingReq.organizationName}</p>
                <ul className="mt-4 flex flex-col gap-1.5 text-sm">
                  {confirmingReq.requestedClaims.map((c) => {
                    const mode = confirmingSel.modes[c];
                    return (
                      <li key={c} className="flex items-center justify-between">
                        <span>{claimLabel(c)}</span>
                        <span
                          className="text-xs font-medium"
                          style={{ color: mode === "share" ? "var(--success)" : mode === "prove" ? "var(--gold)" : "var(--ink-faint)" }}
                        >
                          {mode === "share" ? "Share actual value" : mode === "prove" ? "Prove only (ZKP)" : "Not included"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-5 flex gap-3">
                  <Button size="sm" onClick={() => doApprove(confirming.id)} disabled={busy === confirming.id}>
                    {busy === confirming.id ? "Sharing…" : "Confirm & share"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)} disabled={busy === confirming.id}>
                    Cancel
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="font-display text-lg">Decline this request?</p>
                <p className="mt-1 text-xs text-ink-faint">{confirmingReq.organizationName} will be told you declined. Nothing is shared.</p>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Reason (optional)"
                  rows={3}
                  className="mt-3 w-full rounded-lg border bg-transparent p-2 text-sm"
                  style={{ borderColor: "var(--border-strong)" }}
                />
                <div className="mt-4 flex gap-3">
                  <Button size="sm" onClick={() => doReject(confirming.id)} disabled={busy === confirming.id}>
                    {busy === confirming.id ? "Declining…" : "Confirm decline"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)} disabled={busy === confirming.id}>
                    Back
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </PortalLayout>
  );
}

function ClaimRow({ claimKey, mode, onChange }: { claimKey: string; mode: ClaimMode; onChange: (m: ClaimMode) => void }) {
  const provable = claimKey !== "SKILLS" && isProvable(claimKey as ClaimKey);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)" }}>
      <span className="text-sm">{claimLabel(claimKey)}</span>
      <div className="flex gap-1.5">
        <ModeButton active={mode === "share"} onClick={() => onChange("share")} color="var(--success)">
          {claimKey === "SKILLS" ? "Provide" : "Share value"}
        </ModeButton>
        {provable && (
          <ModeButton active={mode === "prove"} onClick={() => onChange("prove")} color="var(--gold)">
            Prove only (ZKP)
          </ModeButton>
        )}
        <ModeButton active={mode === "exclude"} onClick={() => onChange("exclude")} color="var(--ink-faint)">
          Exclude
        </ModeButton>
      </div>
    </div>
  );
}

function ModeButton({ active, onClick, color, children }: { active: boolean; onClick: () => void; color: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
      style={{ borderColor: active ? color : "var(--border-strong)", color: active ? color : "var(--ink-faint)", background: active ? "color-mix(in srgb, " + color + " 12%, transparent)" : "transparent" }}
    >
      {children}
    </button>
  );
}
