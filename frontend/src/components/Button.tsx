/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

// Gradient + inner highlight + brightness-based hover/active styling, not just a flat
// fill, built on BlockCred's own accent/gold tokens.
type Variant = "primary" | "gold" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANT_STYLE: Record<Variant, React.CSSProperties> = {
  primary: {
    background: "linear-gradient(to bottom, color-mix(in srgb, var(--accent) 88%, white), var(--accent))",
    color: "#ffffff",
    border: "1px solid color-mix(in srgb, var(--accent-deep) 60%, transparent)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25), 0 4px 14px -4px color-mix(in srgb, var(--accent) 50%, transparent)",
  },
  gold: {
    background: "linear-gradient(to bottom, var(--gold-bright), var(--gold))",
    color: "#241c08",
    border: "1px solid color-mix(in srgb, var(--gold) 70%, black)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.4), 0 4px 14px -4px color-mix(in srgb, var(--gold) 55%, transparent)",
  },
  secondary: {
    background: "var(--surface)",
    color: "var(--ink)",
    border: "1px solid var(--border-strong)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06)",
  },
  ghost: {
    background: "transparent",
    color: "var(--ink-muted)",
    border: "1px solid transparent",
  },
  danger: {
    background: "linear-gradient(to bottom, color-mix(in srgb, var(--danger) 88%, white), var(--danger))",
    color: "#ffffff",
    border: "1px solid color-mix(in srgb, var(--danger) 70%, black)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25), 0 4px 14px -4px color-mix(in srgb, var(--danger) 50%, transparent)",
  },
};

const SIZE_CLASS: Record<Size, string> = {
  sm: "px-3.5 py-2 text-xs",
  md: "px-5 py-2.5 text-sm",
  lg: "px-7 py-3.5 text-base",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = "primary", size = "md", className = "", children, style, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium tracking-tight transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] active:brightness-95 disabled:pointer-events-none disabled:opacity-50 ${SIZE_CLASS[size]} ${className}`}
      style={{ ...VARIANT_STYLE[variant], ...style }}
      {...rest}
    >
      {children}
    </button>
  );
});
