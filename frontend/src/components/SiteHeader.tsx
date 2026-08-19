import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { useTheme } from "../hooks/useTheme";
import { ThemeToggleButton } from "./ThemeToggleButton";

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
  const navigate = useNavigate();
  const location = useLocation();
  const wrapperRef = useRef<HTMLDivElement>(null);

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
