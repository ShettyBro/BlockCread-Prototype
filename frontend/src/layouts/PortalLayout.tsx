/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../hooks/useTheme";
import { ThemeToggleButton } from "../components/ThemeToggleButton";
import { useAuth } from "../contexts/AuthContext";
import type { Role } from "../api/types";

type NavItem = { label: string; to: string };

// The exact role a logged-in user holds: distinct from roleLabel, which is the portal
// they're in (e.g. every Institution Admin/Academic Manager/Placement Officer all see
// "Institution" as the portal name, but previously had no indication of which of the
// three they actually were).
const ROLE_DISPLAY: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  INSTITUTION_ADMIN: "Institution Admin",
  ACADEMIC_MANAGER: "Academic Manager",
  PLACEMENT_OFFICER: "Placement Officer",
  STUDENT: "Student",
  RECRUITER: "Recruiter",
};

type Props = {
  roleLabel: string;
  displayName: string;
  navItems: NavItem[];
  title: string;
  children: ReactNode;
};

function SidebarContent({
  roleLabel,
  navItems,
  onNavigate,
}: {
  roleLabel: string;
  navItems: NavItem[];
  onNavigate?: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const specificRole = user ? ROLE_DISPLAY[user.role] : null;

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  return (
    <>
      <Link to="/" className="flex items-center gap-1.5" onClick={onNavigate}>
        <img src="/logo.png" alt="" className="h-9 w-9" />
        <span className="font-brand text-2xl leading-none">BlockCred</span>
      </Link>
      <p className="mt-1 text-[10px] tracking-widest text-ink-faint uppercase">
        {[roleLabel, specificRole !== roleLabel ? specificRole : null, user?.institutionName].filter(Boolean).join(" · ")}
      </p>

      <nav className="mt-8 flex flex-col gap-1">
        {navItems.map((item) => {
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className="rounded-lg px-3 py-2.5 text-sm"
              style={{
                background: active ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "transparent",
                color: active ? "var(--accent)" : "var(--ink-muted)",
              }}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-3">
        <ThemeToggleButton theme={theme} onToggle={toggleTheme} compact />
        <button onClick={handleLogout} className="text-left text-xs text-ink-faint underline underline-offset-4">
          Log out
        </button>
      </div>
    </>
  );
}

export function PortalLayout({ roleLabel, displayName, navItems, title, children }: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user } = useAuth();
  const specificRole = user ? ROLE_DISPLAY[user.role] : null;

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  return (
    <div className="flex min-h-screen">
      <aside
        className="hidden w-60 shrink-0 flex-col border-r p-6 sm:flex"
        style={{ borderColor: "var(--border)", background: "var(--surface)" }}
      >
        <SidebarContent roleLabel={roleLabel} navItems={navItems} />
      </aside>

      {/* Mobile drawer: burger + proper drawer, body-scroll lock, explicit close. */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 sm:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <div
            className="absolute top-0 left-0 flex h-full w-72 flex-col p-6"
            style={{ background: "var(--surface)" }}
          >
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
              className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center text-lg text-ink-faint"
            >
              ✕
            </button>
            <SidebarContent roleLabel={roleLabel} navItems={navItems} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header
          className="flex items-center justify-between border-b px-5 py-5 sm:px-8"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="-ml-1.5 flex h-10 w-10 items-center justify-center text-xl sm:hidden"
            >
              ☰
            </button>
            <p className="font-display text-lg">{title}</p>
          </div>
          <div className="text-right">
            <p className="truncate text-sm text-ink-muted">{displayName}</p>
            <p className="text-[10px] tracking-wide uppercase" style={{ color: "var(--gold)" }}>
              {[specificRole, user?.institutionName].filter(Boolean).join(" · ")}
            </p>
          </div>
        </header>
        <main className="min-w-0 p-5 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
