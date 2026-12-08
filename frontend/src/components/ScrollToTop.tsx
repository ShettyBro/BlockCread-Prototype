/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// React Router's client-side navigation never resets scroll position on its own: a
// route change while scrolled down leaves the browser at that same Y position on the
// new page. Two things had to be fixed together here, not just one:
//
// 1. The browser's own native scroll restoration (history.scrollRestoration defaults to
//    "auto") tries to preserve/restore scroll position across pushState navigations on
//    its own, and can win a race against a plain window.scrollTo call in an effect.
//    Switching it to "manual" once hands scroll position fully over to this component.
// 2. html { scroll-behavior: smooth } (global, for in-page anchor scrolling) means a
//    bare window.scrollTo(0, 0) animates toward the top instead of jumping there.
//    behavior: "instant" explicitly overrides that for this one call.
//
// Mounted once at the router root so no individual page has to remember this itself.
export function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
