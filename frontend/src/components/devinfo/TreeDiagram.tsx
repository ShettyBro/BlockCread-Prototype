/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useRef } from "react";
import { motion, useInView } from "motion/react";

export type TreeBranch = {
  label: string;
  detail: string;
  leaves: string[];
};

export type TreeData = {
  root: { label: string; detail: string };
  branches: TreeBranch[];
};

const TRUNK_HEIGHT = 56;
const STUB_HEIGHT = 40;

// Root -> branches -> leaves, drawn as an actual tree: a trunk line grows down from the
// root, a rail splits horizontally to each branch's x-position, then a stub drops into
// each branch card. A small glowing pulse physically travels that same path after
// the lines finish drawing, then again down into each branch's leaves, so it genuinely
// reads as data flowing from the root out into each subtree rather than a static diagram.
export function TreeDiagram({ data }: { data: TreeData }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.1 });
  const n = data.branches.length;
  const xFor = (i: number) => `${((i + 0.5) / n) * 100}%`;

  const railDelay = 1.1;
  const stubDelay = railDelay + 0.6;
  const branchDelay = stubDelay + 0.35;

  return (
    <div ref={ref} className="w-full">
      {/* Root */}
      <div className="flex justify-center">
        <motion.div
          className="rounded-xl border px-5 py-3 text-center shadow-lg"
          style={{ borderColor: "var(--gold)", background: "var(--surface)" }}
          initial={{ opacity: 0, y: -10 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.4 }}
        >
          <p className="font-display text-sm font-semibold" style={{ color: "var(--gold)" }}>{data.root.label}</p>
          <p className="mt-0.5 text-[11px] text-ink-muted">{data.root.detail}</p>
        </motion.div>
      </div>

      {/* Trunk + rail + stubs, as one relatively-positioned connector zone */}
      <div className="relative" style={{ height: TRUNK_HEIGHT + STUB_HEIGHT }}>
        <svg className="absolute inset-0 h-full w-full overflow-visible">
          {/* trunk */}
          <motion.line
            x1="50%" y1="0" x2="50%" y2={TRUNK_HEIGHT}
            stroke="var(--gold)" strokeWidth="2" strokeOpacity="0.5"
            initial={{ pathLength: 0 }}
            animate={inView ? { pathLength: 1 } : {}}
            transition={{ duration: 0.6, ease: "easeInOut" }}
          />
          {/* rail spanning to each branch */}
          {n > 1 && (
            <motion.line
              x1={xFor(0)} y1={TRUNK_HEIGHT} x2={xFor(n - 1)} y2={TRUNK_HEIGHT}
              stroke="var(--gold)" strokeWidth="2" strokeOpacity="0.5"
              initial={{ pathLength: 0 }}
              animate={inView ? { pathLength: 1 } : {}}
              transition={{ duration: 0.6, delay: railDelay, ease: "easeInOut" }}
            />
          )}
          {/* stub into each branch */}
          {data.branches.map((_, i) => (
            <motion.line
              key={i}
              x1={xFor(i)} y1={TRUNK_HEIGHT} x2={xFor(i)} y2={TRUNK_HEIGHT + STUB_HEIGHT}
              stroke="var(--accent)" strokeWidth="2" strokeOpacity="0.5"
              initial={{ pathLength: 0 }}
              animate={inView ? { pathLength: 1 } : {}}
              transition={{ duration: 0.4, delay: stubDelay, ease: "easeInOut" }}
            />
          ))}
        </svg>

        {/* Traveling light: root -> down trunk -> across rail (all branches lit together) */}
        {inView && (
          <motion.span
            className="absolute h-2.5 w-2.5 rounded-full"
            style={{ background: "var(--gold)", boxShadow: "0 0 10px 3px var(--gold)", left: "50%", top: 0, translateX: "-50%", translateY: "-50%" }}
            animate={{
              top: [0, TRUNK_HEIGHT, TRUNK_HEIGHT, TRUNK_HEIGHT + STUB_HEIGHT],
              left: ["50%", "50%", ...(n > 1 ? [xFor(n - 1), xFor(n - 1)] : ["50%", "50%"])],
              opacity: [0, 1, 1, 0],
            }}
            transition={{ duration: railDelay + 1, times: [0, 0.35, 0.75, 1], ease: "easeInOut" }}
          />
        )}
      </div>

      {/* Branches */}
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-around">
        {data.branches.map((branch, i) => (
          <motion.div
            key={branch.label}
            className="flex-1 rounded-xl border p-4"
            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            initial={{ opacity: 0, y: 14 }}
            animate={inView ? { opacity: 1, y: 0 } : {}}
            transition={{ delay: branchDelay + i * 0.1, duration: 0.4 }}
          >
            <p className="font-display text-sm font-semibold" style={{ color: "var(--accent)" }}>{branch.label}</p>
            <p className="mt-1 text-xs text-ink-muted">{branch.detail}</p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {branch.leaves.map((leaf, j) => (
                <motion.li
                  key={leaf}
                  className="flex items-center gap-2 text-[11px] text-ink-muted"
                  initial={{ opacity: 0, x: -8 }}
                  animate={inView ? { opacity: 1, x: 0 } : {}}
                  transition={{ delay: branchDelay + i * 0.1 + 0.25 + j * 0.08, duration: 0.3 }}
                >
                  <span className="h-1 w-1 shrink-0 rounded-full" style={{ background: "var(--accent)" }} />
                  {leaf}
                </motion.li>
              ))}
            </ul>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
