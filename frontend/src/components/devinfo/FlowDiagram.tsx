/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useRef } from "react";
import { motion, useInView } from "motion/react";

export type FlowStep = {
  label: string;
  detail: string;
  mono?: string;
};

// A vertical animated pipeline: the connecting line "draws" itself top-to-bottom
// (an SVG pathLength animation, not a 3D scene) as it scrolls into view, and each step
// node fades in staggered along the way. Reads as data/execution flowing down the
// pipeline in order, which is what an issuance or verification sequence actually is.
export function FlowDiagram({ steps }: { steps: FlowStep[] }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.15 });
  const rowHeight = 96;
  const totalHeight = steps.length * rowHeight;

  return (
    <div ref={ref} className="relative pl-14" style={{ minHeight: totalHeight }}>
      <svg
        width="28"
        height={totalHeight}
        className="pointer-events-none absolute top-0 left-0"
        style={{ overflow: "visible" }}
      >
        <motion.line
          x1="14"
          y1="0"
          x2="14"
          y2={totalHeight}
          stroke="var(--accent)"
          strokeWidth="2"
          strokeOpacity="0.35"
          initial={{ pathLength: 0 }}
          animate={inView ? { pathLength: 1 } : {}}
          transition={{ duration: steps.length * 0.35, ease: "easeInOut" }}
        />
      </svg>

      {steps.map((step, i) => (
        <motion.div
          key={i}
          className="relative flex flex-col justify-center"
          style={{ height: rowHeight }}
          initial={{ opacity: 0, x: -12 }}
          animate={inView ? { opacity: 1, x: 0 } : {}}
          transition={{ delay: i * 0.35 + 0.15, duration: 0.4 }}
        >
          <motion.div
            className="absolute -left-14 flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-semibold"
            style={{ borderColor: "var(--accent)", background: "var(--surface)", color: "var(--accent)" }}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={inView ? { scale: 1, opacity: 1 } : {}}
            transition={{ delay: i * 0.35, duration: 0.3 }}
          >
            {i + 1}
          </motion.div>
          <p className="font-display text-sm font-medium">{step.label}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{step.detail}</p>
          {step.mono && (
            <code
              className="mt-1.5 inline-block w-fit rounded border px-2 py-1 font-mono text-[11px]"
              style={{ borderColor: "var(--border)", background: "var(--surface-raised)", color: "var(--accent)" }}
            >
              {step.mono}
            </code>
          )}
        </motion.div>
      ))}
    </div>
  );
}
