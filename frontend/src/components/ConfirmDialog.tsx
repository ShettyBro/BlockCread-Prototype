/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useRef } from "react";
import { Button } from "./Button";

export type ConfirmRequest = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
};

// The one shared confirmation dialog for every consequential action across the app
// (issuance, revocation, template activation, publishing a job, creating a privileged
// user, etc.), never a browser confirm()/alert(). request is null when nothing is being
// confirmed; passing a request opens the dialog. busy disables both buttons and swaps
// the confirm label to a loading state while the real backend call is in flight.
export function ConfirmDialog({
  request,
  busy,
  onConfirm,
  onCancel,
}: {
  request: ConfirmRequest | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!request) return;
    confirmRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  if (!request) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-message"
      className="fixed inset-0 z-[100] flex items-center justify-center p-6"
      style={{ background: "color-mix(in srgb, black 60%, transparent)" }}
      onClick={() => !busy && onCancel()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border p-6"
        style={{ borderColor: request.danger ? "var(--danger)" : "var(--border)", background: "var(--surface)" }}
      >
        <p id="confirm-dialog-title" className="font-display text-lg">
          {request.title}
        </p>
        <p id="confirm-dialog-message" className="mt-2 text-sm text-ink-muted">
          {request.message}
        </p>
        <div className="mt-5 flex gap-3">
          <Button
            ref={confirmRef}
            size="sm"
            variant={request.danger ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Working…" : request.confirmLabel}
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
            {request.cancelLabel ?? "Cancel"}
          </Button>
        </div>
      </div>
    </div>
  );
}
