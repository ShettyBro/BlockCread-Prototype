/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { motion } from "motion/react";

export function DeveloperCredit() {
  return (
    <p className="text-xs text-ink-faint">
      © {new Date().getFullYear()} BlockCred. All rights reserved. Developed by{" "}
      <motion.a
        href="https://github.com/ShettyBro"
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold"
        style={{ color: "var(--gold)" }}
        animate={{
          textShadow: [
            "0 0 4px color-mix(in srgb, var(--gold) 55%, transparent)",
            "0 0 12px color-mix(in srgb, var(--gold) 85%, transparent)",
            "0 0 4px color-mix(in srgb, var(--gold) 55%, transparent)",
          ],
        }}
        transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
      >
        ShettyBro
      </motion.a>
    </p>
  );
}
