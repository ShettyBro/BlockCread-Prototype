/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";

const QUERY = "(min-width: 768px)"; // tablet and up, the same cutoff Tailwind's md uses

// Returns null on the very first render (before we've measured anything, avoiding a
// flash of the wrong branch), then true/false and stays live across resize/rotation.
// Institution and recruiter tooling is desktop/tablet-only by explicit product decision,
// and this needs to react if someone rotates a tablet or resizes a window, not just
// check once on load.
export function useIsDesktop(): boolean | null {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mql = window.matchMedia(QUERY);
    setIsDesktop(mql.matches);
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  return isDesktop;
}
