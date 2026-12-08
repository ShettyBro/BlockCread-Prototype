/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";
import { authApi } from "../../api/auth";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { AmbientGlow } from "../../components/AmbientGlow";
import { Button } from "../../components/Button";

// First-login rule: block normal portal navigation until this succeeds.
// RequireAuth redirects here whenever forcePasswordReset is true, for every role.
export default function ResetPasswordPage() {
  const { clearForcePasswordReset, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("Your new password needs to be at least 8 characters.");
      return;
    }
    if (newPassword !== confirm) {
      setError("Those two passwords don't match.");
      return;
    }
    setSubmitting(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      // Password change revokes every session server-side: the cleanest,
      // most honest UX is to send the user back through a fresh login, not pretend the
      // in-memory session is still valid.
      await logout();
      clearForcePasswordReset();
      window.location.href = "/";
    } catch (err) {
      setError(isApiError(err) ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-6">
      <AmbientGlow />
      <div
        className="w-full max-w-sm rounded-2xl border p-8"
        style={{ borderColor: "var(--border)", background: "var(--surface)" }}
      >
        <p className="text-[10px] tracking-[0.25em] text-accent uppercase">First login</p>
        <p className="font-display mt-2 text-xl">Set a new password</p>
        <p className="mt-1 text-xs text-ink-muted">
          For security, you need to set your own password before continuing.
        </p>

        <form className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit}>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Current (temporary) password
            <input
              type={showPw ? "text" : "password"}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="rounded-lg border bg-surface-raised px-3 py-2.5 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            New password
            <input
              type={showPw ? "text" : "password"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              className="rounded-lg border bg-surface-raised px-3 py-2.5 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Confirm new password
            <input
              type={showPw ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              className="rounded-lg border bg-surface-raised px-3 py-2.5 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-ink-faint">
            <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
            Show passwords
          </label>

          {error && <p className="text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

          <Button type="submit" disabled={submitting} className="mt-1 w-full">
            {submitting ? "Setting password…" : "Set password and continue"}
          </Button>
        </form>
      </div>
    </div>
  );
}
