/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useTheme } from "../hooks/useTheme";
import { ThemeToggleButton } from "./ThemeToggleButton";
import { CopyableEmail } from "./CopyableEmail";

const NAV_LINKS = [
  { label: "Home", to: "/" },
  { label: "Check a certificate", to: "/verify" },
  { label: "How it works?", to: "/dev-info" },
];

const LOGIN_OPTIONS = [
  { label: "Institutions", to: "/institution/login" },
  { label: "Students", to: "/student/login" },
  { label: "Recruiters", to: "/recruiter/login" },
];

export function SiteHeader() {
  const { theme, toggleTheme } = useTheme();
  const [loginOpen, setLoginOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileContactOpen, setMobileContactOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mobileWrapperRef = useRef<HTMLDivElement>(null);

  // Click-to-toggle + click-outside-to-close, not hover: a hover/mouseleave pair on a
  // relative wrapper whose box only spans the button (the absolutely-positioned menu
  // doesn't add to that box) closes the menu the instant the pointer moves toward it,
  // and hover has no equivalent on touch anyway.
  useEffect(() => {
    if (!loginOpen) return;
    function handlePointerDown(e: PointerEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setLoginOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLoginOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [loginOpen]);

  // Same click-outside/Escape pattern as the login menu above, for the mobile nav panel.
  useEffect(() => {
    if (!mobileOpen) return;
    function handlePointerDown(e: PointerEvent) {
      if (mobileWrapperRef.current && !mobileWrapperRef.current.contains(e.target as Node)) {
        setMobileOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [mobileOpen]);

  // The nav-links list is only reachable through this mobile panel below sm. Closing
  // it on route change (rather than only on link-click) also covers navigation triggered
  // any other way (e.g. browser back) while the panel happens to be open.
  useEffect(() => {
    setMobileOpen(false);
    setMobileContactOpen(false);
  }, [location.pathname]);

  return (
    <header
      className="sticky top-0 z-30 flex items-center justify-between border-b px-6 py-3.5 backdrop-blur-lg lg:px-10"
      style={{
        borderColor: "var(--border)",
        background: "color-mix(in srgb, var(--surface) 88%, transparent)",
        boxShadow: "0 1px 0 color-mix(in srgb, var(--gold) 8%, transparent)",
      }}
    >
      <Link to="/" className="flex shrink-0 items-center gap-2.5">
        <img src="/logo.png" alt="" className="h-10 w-10 sm:h-11 sm:w-11" />
        <span className="font-brand text-2xl leading-none sm:text-3xl">BlockCred</span>
      </Link>

      <nav className="hidden items-center gap-1 text-sm sm:flex">
        {NAV_LINKS.map((link) => {
          const active = location.pathname === link.to;
          return (
            <Link
              key={link.to}
              to={link.to}
              className="relative px-3.5 py-2 font-medium transition-colors"
              style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
            >
              {link.label}
              {active && (
                <motion.span
                  layoutId="nav-active-pill"
                  className="absolute inset-x-2 bottom-0.5 h-0.5 rounded-full"
                  style={{ background: "var(--accent)" }}
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
            </Link>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-2.5">
        <ThemeToggleButton theme={theme} onToggle={toggleTheme} />

        <div className="relative sm:hidden" ref={mobileWrapperRef}>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-haspopup="menu"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="flex h-9 w-9 items-center justify-center rounded-full border"
            style={{ borderColor: "var(--border-strong)", color: "var(--ink-muted)" }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <motion.path
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                animate={mobileOpen ? { d: "M3 3l10 10", opacity: 1 } : { d: "M2 4h12", opacity: 1 }}
                transition={{ duration: 0.15 }}
              />
              <motion.path
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                d="M2 8h12"
                animate={{ opacity: mobileOpen ? 0 : 1 }}
                transition={{ duration: 0.1 }}
              />
              <motion.path
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                animate={mobileOpen ? { d: "M3 13l10-10", opacity: 1 } : { d: "M2 12h12", opacity: 1 }}
                transition={{ duration: 0.15 }}
              />
            </svg>
          </button>

          <AnimatePresence>
            {mobileOpen && (
              <motion.div
                role="menu"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-xl border shadow-xl"
                style={{ borderColor: "var(--border)", background: "var(--surface)" }}
              >
                {NAV_LINKS.map((link) => {
                  const active = location.pathname === link.to;
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      role="menuitem"
                      onClick={() => setMobileOpen(false)}
                      className="block px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-surface-raised"
                      style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
                    >
                      {link.label}
                    </Link>
                  );
                })}

                <div style={{ borderTop: "1px solid var(--border)" }}>
                  <button
                    role="menuitem"
                    onClick={() => setMobileContactOpen((v) => !v)}
                    aria-expanded={mobileContactOpen}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-surface-raised"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Contact us
                    <motion.svg
                      width="10"
                      height="10"
                      viewBox="0 0 12 12"
                      fill="none"
                      animate={{ rotate: mobileContactOpen ? 180 : 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </motion.svg>
                  </button>
                  <AnimatePresence>
                    {mobileContactOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden"
                      >
                        <div className="flex flex-col gap-2 px-4 pb-4 pt-1">
                          <CopyableEmail />
                          <a
                            href="https://github.com/ShettyBro"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-ink-faint hover:underline"
                          >
                            Talk to the developer on GitHub
                          </a>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="relative" ref={wrapperRef}>
          <button
            onClick={() => setLoginOpen((v) => !v)}
            aria-expanded={loginOpen}
            aria-haspopup="menu"
            className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-black shadow-sm transition-[filter] hover:brightness-105"
            style={{ background: "var(--accent)" }}
          >
            Log in
            <motion.svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              animate={{ rotate: loginOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </motion.svg>
          </button>
          {loginOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-40 mt-2 w-48 overflow-hidden rounded-xl border shadow-xl"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              {LOGIN_OPTIONS.map((opt) => (
                <button
                  key={opt.to}
                  role="menuitem"
                  onClick={() => {
                    setLoginOpen(false);
                    navigate(opt.to);
                  }}
                  className="block w-full px-4 py-3 text-left text-sm transition-colors hover:bg-surface-raised"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
