/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import type { Theme } from "../hooks/useTheme";

function SunIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.4M12 19.1v2.4M4.5 12H2M22 12h-2.5M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.5 14.7A8.5 8.5 0 1 1 9.3 3.5a7 7 0 0 0 11.2 11.2Z" />
    </svg>
  );
}

export function ThemeToggleButton({
  theme,
  onToggle,
  compact,
}: {
  theme: Theme;
  onToggle: () => void;
  compact?: boolean;
}) {
  return (
    <button
      onClick={onToggle}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      className={
        compact
          ? "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
          : "flex h-9 w-9 items-center justify-center rounded-full border"
      }
      style={{ borderColor: "var(--border-strong)", color: "var(--ink-muted)" }}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
      {compact && <span>{theme === "dark" ? "Switch to light" : "Switch to dark"}</span>}
    </button>
  );
}
