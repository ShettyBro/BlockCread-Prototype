/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Two corner blobs, pushed outside the content area so the center of the page stays
// clean: pure CSS, no per-frame JS/canvas loop. Light theme keeps a very faint
// version; dark theme is deliberately more visible. Turns off cleanly under
// prefers-reduced-motion via the animation-duration override set globally in index.css.
export function AmbientGlow() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="glow-blob glow-blob-a" />
      <div className="glow-blob glow-blob-b" />
    </div>
  );
}
