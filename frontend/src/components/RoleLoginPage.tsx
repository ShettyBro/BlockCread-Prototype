/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AmbientGlow } from "./AmbientGlow";
import { Button } from "./Button";
import { useAuth } from "../contexts/AuthContext";
import { isApiError } from "../contexts/AuthContext";
import { authApi } from "../api/auth";
import type { Role } from "../api/types";

type Props = {
  roleLabel: string;
  tagline: string;
  panelPath: string;
  expectedRoles: Role[];
  idLabel?: string;
};

// Every role's own login portal: used so a login that succeeds but on the wrong portal
// (e.g. a student's credentials entered on the institution login page) can point the
// visitor at the correct one instead of silently continuing into a panel that isn't
// theirs.
const ROLE_PORTAL: Record<Role, { label: string; path: string }> = {
  SUPER_ADMIN: { label: "Admin", path: "/ad-login" },
  INSTITUTION_ADMIN: { label: "Institution", path: "/institution/login" },
  ACADEMIC_MANAGER: { label: "Institution", path: "/institution/login" },
  PLACEMENT_OFFICER: { label: "Institution", path: "/institution/login" },
  STUDENT: { label: "Student", path: "/student/login" },
  RECRUITER: { label: "Recruiter", path: "/recruiter/login" },
};

export function RoleLoginPage({ roleLabel, tagline, panelPath, expectedRoles, idLabel = "Login ID" }: Props) {
  const navigate = useNavigate();
  const { login, logout } = useAuth();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  async function handleForgotPassword() {
    // The real backend endpoint doesn't take an email/loginId at all in this prototype:
    // it always returns the same static "contact your admin" guidance (see
    // backend/src/services/AuthService.js forgotPassword), so this is a one-click
    // reveal, not a form, matching what the API actually does rather than implying a
    // reset email gets sent.
    const { message } = await authApi.forgotPassword();
    setForgotMessage(message);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const loggedInUser = await login(loginId, password);
      if (!expectedRoles.includes(loggedInUser.role)) {
        await logout();
        const portal = ROLE_PORTAL[loggedInUser.role];
        setError(
          portal
            ? `This is a ${portal.label} account — log in from the ${portal.label} portal instead.`
            : "This account can't log in here.",
        );
        return;
      }
      // Backend resolves the real role server-side; the check above just
      // confirms it matches the portal the visitor is actually on.
      navigate(panelPath);
    } catch (err) {
      if (isApiError(err)) {
        if (err.code === "AUTH_TOO_MANY_ATTEMPTS") {
          setError(`Too many attempts. Try again${err.retryAfterSeconds ? ` in about ${Math.ceil(err.retryAfterSeconds / 60)} min` : " later"}.`);
        } else {
          setError("That login ID or password isn't right.");
        }
      } else {
        setError("Couldn't reach the server. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-6">
      <AmbientGlow />

      <Link to="/" className="absolute top-6 left-6 text-xs tracking-widest text-accent uppercase">
        ← BlockCred
      </Link>

      <div
        className="w-full max-w-sm rounded-2xl border p-8"
        style={{ borderColor: "var(--border)", background: "var(--surface)" }}
      >
        <p className="text-[10px] tracking-[0.25em] text-accent uppercase">{roleLabel}</p>
        <p className="font-display mt-2 text-xl">Log in</p>
        <p className="mt-1 text-xs text-ink-muted">{tagline}</p>

        <form className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit} autoComplete="on">
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            {idLabel}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              required
              className="rounded-lg border bg-surface-raised px-3 py-2.5 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Password
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                name="current-password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-lg border bg-surface-raised px-3 py-2.5 pr-16 text-sm outline-none"
                style={{ borderColor: "var(--border-strong)" }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-ink-faint"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          {error && (
            <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
              {error}
            </p>
          )}

          <Button type="submit" disabled={submitting} className="mt-2 w-full">
            {submitting ? "Logging in…" : "Log in"}
          </Button>
        </form>

        {forgotMessage ? (
          <p className="mt-4 text-xs text-ink-muted">{forgotMessage}</p>
        ) : (
          <button onClick={handleForgotPassword} className="mt-4 text-xs text-ink-faint underline underline-offset-4">
            Forgot password?
          </button>
        )}
      </div>
    </div>
  );
}
