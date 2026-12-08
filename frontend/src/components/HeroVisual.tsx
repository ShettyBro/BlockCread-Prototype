/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { motion } from "motion/react";

// Positioned to clear the card's actual printed content (logo top-left, name/body in the
// middle, cert ID + seal along the bottom). Each badge sits in the empty margin outside
// the card edge rather than overlapping it, so nothing on the certificate gets covered.
const BADGES = [
  { label: "SHA-256 hashed", delay: 0.6, top: "-9%", left: "-13%" },
  { label: "ECDSA P-256 signed", delay: 0.8, top: "40%", right: "-19%" },
  { label: "Anchored on Polygon", delay: 1.0, bottom: "-9%", left: "-11%" },
];

// A built, not photographed, hero graphic: a tilted certificate card with the real
// brand mark, floating gently with a fixed soft 3D tilt (not a full free-orbiting 3D
// scene) plus a few small trust badges drifting in around it so the hero communicates
// more than the headline text alone.
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-md" style={{ perspective: "1400px" }}>
      <motion.div
        initial={{ opacity: 0, y: 30, rotateY: -18 }}
        animate={{ opacity: 1, y: [0, -14, 0], rotateY: -18 }}
        transition={{
          opacity: { duration: 0.7 },
          y: { duration: 6, repeat: Infinity, ease: "easeInOut", delay: 0.7 },
        }}
        style={{ transformStyle: "preserve-3d" }}
        className="relative"
      >
        <div
          className="relative overflow-hidden rounded-2xl border p-5 shadow-2xl sm:p-7"
          style={{
            // Intentionally no fixed aspect-ratio: at max-w-md this content naturally
            // lands close to A4-landscape proportions anyway, but locking the ratio
            // forced the height down on narrow mobile viewports while the content
            // height stayed fixed: the certificate ID/seal row was clipped off the
            // bottom by overflow-hidden. Letting height follow content keeps every
            // field visible at any width.
            borderColor: "var(--gold)",
            background: "linear-gradient(155deg, var(--surface-raised), var(--surface))",
            boxShadow: "0 40px 80px -30px rgba(var(--shadow-color), 0.5)",
          }}
        >
          <div
            className="pointer-events-none absolute inset-2.5 rounded-xl border"
            style={{ borderColor: "color-mix(in srgb, var(--gold) 35%, transparent)" }}
          />
          {/* Faint corner flourishes: a common certificate motif, kept subtle */}
          {[
            { top: "10px", left: "10px", rotate: "0deg" },
            { top: "10px", right: "10px", rotate: "90deg" },
            { bottom: "10px", right: "10px", rotate: "180deg" },
            { bottom: "10px", left: "10px", rotate: "270deg" },
          ].map((c, i) => (
            <svg
              key={i}
              width="20"
              height="20"
              viewBox="0 0 20 20"
              className="pointer-events-none absolute z-10"
              style={{ ...c, transform: `rotate(${c.rotate})`, opacity: 0.5 }}
            >
              <path d="M1 1H9M1 1V9" stroke="var(--gold)" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
          ))}

          <div className="relative z-10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="" className="h-6 w-6" />
              <span className="font-brand text-base leading-none">BlockCred</span>
            </div>
            <p className="text-[8px] font-medium tracking-[0.25em] text-ink-faint uppercase">Certificate of Achievement</p>
          </div>

          <div className="relative z-10 mt-6 sm:mt-9">
            <p className="text-[10px] text-ink-faint italic">This certifies that</p>
            <p className="font-display mt-2 text-[1.35rem] leading-tight font-semibold whitespace-nowrap sm:text-[1.65rem]">
              Sudeep J Shivashettar
            </p>
            <p className="mt-1.5 text-[12px] text-ink-muted sm:text-[13px]">
              has completed the <span style={{ color: "var(--ink)" }}>BlockCred SAS Prototype</span>
            </p>
          </div>

          <div
            className="relative z-10 mt-7 h-px w-full"
            style={{ background: "linear-gradient(90deg, color-mix(in srgb, var(--gold) 55%, transparent), transparent)" }}
          />

          <div className="relative z-10 mt-5 flex items-end justify-between">
            <div className="flex flex-col gap-2.5">
              <div>
                <p className="text-[8px] font-medium tracking-[0.2em] text-ink-faint uppercase">Certificate ID</p>
                <p className="font-mono text-[11px] text-ink-muted">BC-7K2M9XQP4R</p>
              </div>
              <div>
                <p className="text-[8px] font-medium tracking-[0.2em] text-ink-faint uppercase">Issued</p>
                <p className="text-[11px] text-ink-muted">01 September 2026</p>
              </div>
            </div>

            {/* Gold seal medallion: real curved "VERIFIED" text via an SVG textPath */}
            <div className="relative h-[70px] w-[70px] shrink-0">
              <motion.svg
                viewBox="0 0 100 100"
                className="absolute inset-0"
                animate={{ rotate: 360 }}
                transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
              >
                <defs>
                  <path id="seal-ring" d="M50,10 a40,40 0 1,1 -0.1,0" fill="none" />
                </defs>
                <circle cx="50" cy="50" r="47" fill="none" stroke="var(--gold)" strokeWidth="1" opacity="0.35" />
                <text fill="var(--gold)" fontSize="8.2" letterSpacing="2.4" fontWeight="600">
                  <textPath href="#seal-ring" startOffset="2%">
                    VERIFIED • SECURED • VERIFIED •
                  </textPath>
                </text>
              </motion.svg>
              <div
                className="absolute inset-[14px] flex items-center justify-center rounded-full border"
                style={{
                  borderColor: "var(--gold)",
                  background: "radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--gold) 30%, transparent), color-mix(in srgb, var(--gold) 8%, transparent))",
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M5 13l4 4L19 7" stroke="var(--gold)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
          </div>

          <motion.div
            className="pointer-events-none absolute -inset-1 rounded-2xl"
            style={{ boxShadow: "0 0 0 1px color-mix(in srgb, var(--gold) 25%, transparent)" }}
            animate={{ opacity: [0.4, 0.9, 0.4] }}
            transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>

        <div
          className="pointer-events-none absolute -inset-16 -z-10 rounded-full blur-3xl"
          style={{ background: "color-mix(in srgb, var(--accent) 22%, transparent)" }}
        />

        {/* Badges live inside the same floating wrapper as the card so they drift in
            sync with it, instead of staying fixed while the card floats past them. */}
        {BADGES.map((b) => (
          <motion.div
            key={b.label}
            initial={{ opacity: 0, y: 12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: b.delay, duration: 0.5 }}
            className="absolute z-20 hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium whitespace-nowrap shadow-lg sm:flex"
            style={{
              top: b.top,
              left: b.left,
              right: b.right,
              bottom: b.bottom,
              borderColor: "var(--border)",
              background: "var(--surface)",
              color: "var(--ink-muted)",
            }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--success)" }} />
            {b.label}
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}
