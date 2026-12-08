/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { AnimatePresence, motion } from "motion/react";
import { verificationApi } from "../api/verification";
import { isApiError } from "../contexts/AuthContext";
import type { VerificationResult } from "../api/types";
import { QrScanner } from "./QrScanner";

type Stage = "idle" | "popup-spin" | "popup-reveal" | "settled";

// Plain-language first; technical terms only ever appear in the secondary "details"
// area below, never here.
const CHECK_STEPS = ["Checking credential", "Verifying issuer", "Checking record integrity", "Confirming blockchain record"];

const STATUS_COPY: Record<VerificationResult["status"], string> = {
  VALID: "Credential verified",
  MALFORMED_ID: "That doesn't look like a valid certificate ID",
  NOT_FOUND: "We couldn't find a certificate with that ID",
  TAMPERED: "This record doesn't match what was originally issued",
  REVOKED: "This certificate has been revoked",
  BLOCKCHAIN_UNCONFIRMED: "Still waiting on blockchain confirmation — try again shortly",
  STORAGE_UNAVAILABLE: "The certificate image is temporarily unavailable",
  VERIFICATION_UNAVAILABLE: "Verification is temporarily unavailable — try again shortly",
  INTERNAL_ERROR: "Something went wrong on our end — please try again",
};

// A freshly issued certificate's on-chain anchor can still be confirming when someone
// scans its QR code seconds later. These three statuses mean "ask again shortly," not
// "this is broken," so we quietly retry a few times before ever showing a failure state.
const PENDING_STATUSES = new Set<VerificationResult["status"]>([
  "BLOCKCHAIN_UNCONFIRMED",
  "STORAGE_UNAVAILABLE",
  "VERIFICATION_UNAVAILABLE",
]);
const MAX_POLL_ATTEMPTS = 6;
const POLL_INTERVAL_MS = 3000;

function truncateHash(hash: string) {
  return `${hash.slice(0, 10)}…${hash.slice(-8)}`;
}

export function VerificationFlow({ initialCertId }: { initialCertId?: string }) {
  const [stage, setStage] = useState<Stage>("idle");
  const [certId, setCertId] = useState(initialCertId ?? "");
  const [stepIndex, setStepIndex] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);
  const autoStarted = useRef(false);
  const checkToken = useRef(0);

  useEffect(() => {
    if (stage !== "popup-spin") return;
    setStepIndex(0);
    const interval = window.setInterval(() => {
      setStepIndex((i) => (i + 1) % CHECK_STEPS.length);
    }, 400);
    return () => window.clearInterval(interval);
  }, [stage]);

  useEffect(() => {
    if (initialCertId && !autoStarted.current) {
      autoStarted.current = true;
      startCheck(initialCertId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCertId]);

  async function startCheck(idOverride?: string) {
    const id = (idOverride ?? certId).trim();
    if (!id) return;
    const token = ++checkToken.current;
    setStage("popup-spin");
    setShowDetails(false);
    setResult(null);
    setPollAttempt(0);

    const fetchOnce = () =>
      verificationApi.verify(id).catch(
        (err): VerificationResult => ({
          status: isApiError(err) && err.status === 429 ? "VERIFICATION_UNAVAILABLE" : "INTERNAL_ERROR",
          authentic: false,
        }),
      );

    const minSpinTime = new Promise((resolve) => window.setTimeout(resolve, 1600));
    const [, firstResult] = await Promise.all([minSpinTime, fetchOnce()]);
    if (checkToken.current !== token) return;

    let latest = firstResult;
    let attempt = 0;
    while (PENDING_STATUSES.has(latest.status) && attempt < MAX_POLL_ATTEMPTS) {
      attempt += 1;
      setPollAttempt(attempt);
      await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
      if (checkToken.current !== token) return;
      latest = await fetchOnce();
      if (checkToken.current !== token) return;
    }

    setResult(latest);
    setStage("popup-reveal");
    window.setTimeout(() => {
      if (checkToken.current === token) setStage("settled");
    }, 2000);
  }

  function reset() {
    checkToken.current += 1;
    setStage("idle");
    setResult(null);
    setPollAttempt(0);
  }

  const handleQrDetected = useCallback((id: string) => {
    setScannerOpen(false);
    setCertId(id);
    startCheck(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCopyLink() {
    if (!result?.certificateId) return;
    await navigator.clipboard.writeText(`${window.location.origin}/verify/${result.certificateId}`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const showingOverlay = stage === "popup-spin" || stage === "popup-reveal";
  const details = result?.technicalDetails;

  return (
    <div className="w-full max-w-5xl">
      {/* Search bar: always in its normal spot on the page */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          value={certId}
          onChange={(e) => setCertId(e.target.value)}
          disabled={stage !== "idle"}
          placeholder="Enter a certificate ID"
          className="flex-1 rounded-lg border bg-surface px-4 py-3 text-sm outline-none"
          style={{ borderColor: "var(--border-strong)" }}
        />
        <button
          onClick={() => startCheck()}
          disabled={stage !== "idle" || !certId.trim()}
          className="rounded-lg px-6 py-3 text-sm font-medium text-black disabled:opacity-50"
          style={{ background: "var(--accent)" }}
        >
          Check certificate
        </button>
        <button
          onClick={() => setScannerOpen(true)}
          disabled={stage !== "idle"}
          title="Scan a QR code instead"
          aria-label="Scan a QR code instead"
          className="flex items-center justify-center rounded-lg border px-4 py-3 disabled:opacity-50"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <path d="M14 14h3v3h-3zM19 14h2M14 19h2M19 19h2" />
          </svg>
        </button>
      </div>

      <QrScanner open={scannerOpen} onClose={() => setScannerOpen(false)} onDetected={handleQrDetected} />

      {/* Where the result settles once checking is done */}
      <div className="relative mt-6 min-h-[3rem]">
        <AnimatePresence>
          {stage === "settled" && result && (
            <motion.div
              layoutId="verify-card"
              className="flex flex-col gap-6 rounded-2xl border p-6 sm:flex-row sm:items-start"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <div className="shrink-0">
                <CertificateFace compact watermark result={result} />
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className="text-xs font-semibold tracking-widest uppercase"
                  style={{ color: result.status === "VALID" ? "var(--success)" : "var(--danger)" }}
                >
                  {result.status === "VALID" ? "✓ " : "✕ "}
                  {STATUS_COPY[result.status]}
                </p>

                {result.status === "VALID" ? (
                  <>
                    <p className="font-display mt-2 text-lg">{result.studentName}</p>
                    <p className="text-sm text-ink-muted">
                      {result.course} — {result.institutionName}
                    </p>
                    <p className="mt-3 text-xs text-ink-faint">
                      This preview is watermarked and can't be downloaded — it's here so you
                      can confirm the details match, not to use as a copy of the certificate.
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-ink-muted">
                    {result.status === "REVOKED" && result.revokedAt
                      ? `Revoked on ${new Date(result.revokedAt).toLocaleDateString()}.`
                      : "Double-check the ID and try again, or contact the issuing institution."}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-3">
                  {result.status === "VALID" && (
                    <button
                      onClick={handleCopyLink}
                      className="rounded-lg px-4 py-2 text-xs font-medium text-black"
                      style={{ background: "var(--accent)" }}
                    >
                      {copied ? "Link copied" : "Copy verification link"}
                    </button>
                  )}
                  <button
                    onClick={reset}
                    className="rounded-lg px-4 py-2 text-xs font-medium text-ink-faint underline underline-offset-4"
                  >
                    Check another
                  </button>
                </div>

                {details && (
                  <>
                    <button
                      onClick={() => setShowDetails((v) => !v)}
                      className="mt-5 flex items-center gap-1 text-xs font-medium"
                      style={{ color: "var(--accent)" }}
                    >
                      {showDetails ? "Hide" : "Show"} how this was verified {showDetails ? "▲" : "▼"}
                    </button>

                    <AnimatePresence>
                      {showDetails && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div
                            className="mt-3 rounded-xl border p-4 text-xs"
                            style={{ borderColor: "var(--border)", background: "var(--bg)" }}
                          >
                            <p className="text-ink-muted">
                              A database record alone can be edited by whoever controls the
                              database. To rule that out, this result is independently
                              confirmed against a public blockchain record that no single
                              party — including us — can quietly rewrite:
                            </p>
                            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 font-mono">
                              <DetailRow label="Network" value={details.network ?? "Pending confirmation"} />
                              {details.contractAddress && (
                                <DetailRow label="Contract" value={truncateHash(details.contractAddress)} />
                              )}
                              {details.blockchainTransactionHash && (
                                <TransactionDetailRow network={details.network} hash={details.blockchainTransactionHash} />
                              )}
                              {details.blockNumber != null && (
                                <DetailRow label="Block" value={String(details.blockNumber)} />
                              )}
                              <DetailRow label="Credential hash" value={truncateHash(details.credentialHash)} />
                              <DetailRow label="Signature" value={`${details.signatureAlgorithm} (${details.curve})`} />
                              <DetailRow label="Encoding" value={details.signatureEncoding} />
                              <DetailRow label="Crypto profile" value={details.cryptographicProfile} />
                              <DetailRow
                                label="Merkle proof"
                                value={details.merkleVerified ? "Verified" : "Not applicable"}
                              />
                            </dl>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Popup overlay: pops to the front of the whole page while checking */}
      <AnimatePresence>
        {showingOverlay && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center px-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="absolute inset-0"
              style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <div className="relative flex flex-col items-center">
              <motion.div layoutId="verify-card" style={{ perspective: "1400px" }}>
                <motion.div
                  style={{ transformStyle: "preserve-3d" }}
                  animate={stage === "popup-spin" ? { rotateY: [0, 360] } : { rotateY: 0 }}
                  transition={
                    stage === "popup-spin"
                      ? { duration: 1.0, repeat: Infinity, ease: "linear" }
                      : { duration: 0.4 }
                  }
                >
                  <CertificateFace loading={stage === "popup-spin"} watermark={stage === "popup-reveal"} result={result} />
                </motion.div>
                <div
                  className="pointer-events-none absolute -inset-10 -z-10 rounded-3xl blur-3xl"
                  style={{ background: "color-mix(in srgb, var(--gold) 35%, transparent)" }}
                />
              </motion.div>
              {stage === "popup-spin" && (
                <p className="mt-6 text-xs tracking-widest text-white/80 uppercase">
                  {pollAttempt > 0 ? "Confirming on the blockchain — almost there" : CHECK_STEPS[stepIndex]}
                </p>
              )}
              {stage === "popup-spin" && pollAttempt > 0 && (
                <p className="mt-2 text-[10px] tracking-widest text-white/50 normal-case">
                  A freshly issued certificate can take up to a minute to confirm — rechecking automatically…
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-ink-faint whitespace-nowrap">{label}</dt>
      <dd className="text-ink-muted break-words">{value}</dd>
    </>
  );
}

// Currently deployed on Ethereum Sepolia (chain 11155111); mainnet etherscan.io has no
// record of a testnet transaction, which is why "it can't be found" there. Polygon kept
// separate in case a Polygon-anchored certificate is ever checked again (pre-migration
// history, or if the network is switched back).
function explorerTxUrl(network: string | null, hash: string): string | null {
  if (!network) return null;
  const n = network.toUpperCase();
  if (n === "ETHEREUM") return `https://sepolia.etherscan.io/tx/${hash}`;
  if (n === "POLYGON") return `https://amoy.polygonscan.com/tx/${hash}`;
  return null;
}

function TransactionDetailRow({ network, hash }: { network: string | null; hash: string }) {
  const [copied, setCopied] = useState(false);
  const explorerUrl = explorerTxUrl(network, hash);

  async function handleCopy() {
    await navigator.clipboard.writeText(hash);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <dt className="text-ink-faint whitespace-nowrap">Transaction</dt>
      <dd className="text-ink-muted">
        <span className="break-all">{hash}</span>
        <span className="mt-1 flex items-center gap-3">
          <button type="button" onClick={handleCopy} className="text-accent hover:underline">
            {copied ? "Copied" : "Copy"}
          </button>
          {explorerUrl && (
            <a href={explorerUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              View on Etherscan ↗
            </a>
          )}
        </span>
      </dd>
    </>
  );
}

// A4 landscape proportions (297:210 ≈ 1.414:1): this preview mirrors the real
// certificate's actual page shape (A4 landscape is the product default) rather than an
// arbitrary square card.
function CertificateFace({
  loading,
  compact,
  watermark,
  result,
}: {
  loading?: boolean;
  compact?: boolean;
  watermark?: boolean;
  result?: VerificationResult | null;
}) {
  const width = compact ? "w-72 sm:w-80 md:w-96 lg:w-[26rem]" : "w-[min(88vw,560px)]";
  const valid = result?.status === "VALID";
  return (
    <div
      className={`relative flex ${width} flex-col justify-between overflow-hidden rounded-2xl border p-6 shadow-2xl`}
      style={{
        aspectRatio: "1.414 / 1",
        borderColor: valid || loading ? "var(--gold)" : "var(--danger)",
        background: "var(--surface-raised)",
        boxShadow: "0 30px 60px -20px rgba(var(--shadow-color), 0.45)",
      }}
    >
      {valid && result?.webpUrl && !loading && (
        <img
          src={result.webpUrl}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-90 select-none"
          draggable={false}
        />
      )}
      <div
        className="pointer-events-none absolute inset-2.5 rounded-xl border"
        style={{ borderColor: `color-mix(in srgb, ${valid || loading ? "var(--gold)" : "var(--danger)"} 40%, transparent)` }}
      />

      {/* Never downloadable, never the real artifact. The actual anti-forgery
          "VERIFICATION COPY" mark is already baked server-side into the real image
          (WebPService.js) — this overlay is purely a BlockCred brand watermark on top of
          it, with its own small "Verification copy" caption, not a second copy of the
          certificate's own text. */}
      {watermark && !loading && valid && (
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 -rotate-[22deg] flex-col items-center gap-1 opacity-35 select-none"
        >
          <div className="flex items-center gap-2">
            <img src="/logo.png" alt="" className="h-8 w-8 sm:h-9 sm:w-9" draggable={false} />
            {/* Fixed gold rather than the theme's --ink token: this sits on top of an
                arbitrary institution certificate background, not the app's own UI surface,
                so it needs a color that reads on any background, light or dark. */}
            <span
              className="font-display text-2xl whitespace-nowrap sm:text-3xl"
              style={{ color: "var(--gold)" }}
            >
              BlockCred
            </span>
          </div>
          <span
            className="text-[10px] tracking-[0.2em] whitespace-nowrap uppercase sm:text-xs"
            style={{ color: "var(--gold)" }}
          >
            Verification copy
          </span>
        </div>
      )}

      {loading ? (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <div
            className="h-10 w-10 rounded-full border-2 border-t-transparent"
            style={{ borderColor: "var(--gold)", borderTopColor: "transparent" }}
          />
        </div>
      ) : valid && !result?.webpUrl ? (
        <>
          <div className="relative z-10">
            <p className="text-[10px] tracking-[0.25em] text-ink-faint uppercase">
              {result?.institutionName}
            </p>
            <p className="font-display mt-3 text-xl text-ink">{result?.studentName}</p>
            <p className="mt-1 text-xs text-ink-muted">{result?.course}</p>
          </div>
          <div className="relative z-10 flex items-end justify-between">
            <div>
              <p className="text-[9px] tracking-widest text-ink-faint uppercase">Issued</p>
              <p className="font-display text-xs text-ink-muted">
                {result?.issuedAt ? new Date(result.issuedAt).toLocaleDateString() : "—"}
              </p>
            </div>
            <div
              className="flex h-10 w-10 items-center justify-center rounded-full border-2 text-xs"
              style={{ borderColor: "var(--gold)", color: "var(--gold)" }}
            >
              ✓
            </div>
          </div>
        </>
      ) : valid ? null : (
        <div className="relative z-10 flex h-full flex-col items-center justify-center gap-3 text-center">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full border-2 text-xs"
            style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
          >
            ✕
          </div>
          <p className="text-xs text-ink-muted">{result ? STATUS_COPY[result.status] : ""}</p>
        </div>
      )}
    </div>
  );
}
