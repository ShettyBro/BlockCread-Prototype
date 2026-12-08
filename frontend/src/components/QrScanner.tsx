/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import jsQR from "jsqr";

type Props = {
  open: boolean;
  onClose: () => void;
  onDetected: (certificateId: string) => void;
};

function extractCertificateId(raw: string): string {
  try {
    const url = new URL(raw);
    const match = url.pathname.match(/\/verify\/([^/]+)/);
    if (match) return decodeURIComponent(match[1]);
  } catch {
    // not a URL: treat the raw scanned text as the certificate ID itself
  }
  return raw.trim();
}

// Pure-JS decoding (jsQR, sampling video frames onto a canvas) rather than the native
// Barcode Detection API, which is still unsupported in a lot of real browsers (most
// iOS Safari versions, several desktop browsers) and would otherwise skip asking for
// the camera at all there. This works identically everywhere getUserMedia works, so
// the camera permission prompt is always real, never a simulated one.
export function QrScanner({ open, onClose, onDetected }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [permissionState, setPermissionState] = useState<"requesting" | "granted" | "denied">("requesting");

  useEffect(() => {
    if (!open) return;
    setPermissionState("requesting");
    let cancelled = false;

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        // The <video>/<canvas> elements are always mounted while the modal is open (see
        // render below), never gated behind permissionState, so videoRef.current is
        // already a real DOM node here regardless of state, and it's safe to flip to
        // "granted" (making the viewfinder visible) before attaching the stream, rather
        // than trying to play a still-display:none video in browsers that pause decoding
        // for hidden elements.
        setPermissionState("granted");
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const canvas = canvasRef.current ?? document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          if (video && ctx && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
            if (code?.data) {
              onDetected(extractCertificateId(code.data));
              return;
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) setPermissionState("denied");
      }
    }

    start();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, onDetected]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 px-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* A dedicated backdrop layer, opaque enough to read clearly even against the
              dark theme's own near-black background (a bare rgba(0,0,0,0.85) alone was
              nearly indistinguishable from the page behind it there). */}
          <div
            className="absolute inset-0 -z-10"
            style={{ background: "rgba(2,4,10,0.94)", backdropFilter: "blur(6px)" }}
          />

          {/* Always mounted while the modal is open (never gated behind permissionState)
              so the video ref exists the instant getUserMedia resolves — attaching the
              stream to a ref that only appears once state flips to "granted" loses the
              race against React's own render cycle and the feed silently never shows. */}
          <div
            className="relative w-full max-w-sm overflow-hidden rounded-2xl border-2"
            style={{
              borderColor: "var(--gold)",
              aspectRatio: "1 / 1",
              display: permissionState === "granted" ? "block" : "none",
            }}
          >
            <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-6 rounded-xl border-2" style={{ borderColor: "var(--gold)" }} />
            <motion.div
              className="pointer-events-none absolute inset-x-6 h-0.5"
              style={{ background: "var(--gold)", boxShadow: "0 0 12px var(--gold)" }}
              animate={{ top: ["8%", "92%", "8%"] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
          <canvas ref={canvasRef} className="hidden" />

          {permissionState === "requesting" && (
            <p className="max-w-xs text-center text-sm text-white/80">
              Asking for camera access — this is only used to read the QR code on your certificate.
            </p>
          )}

          {permissionState === "denied" && (
            <div className="max-w-xs text-center text-sm text-white/80">
              <p>Camera access was denied or unavailable.</p>
              <p className="mt-2">You can still check a certificate by typing its ID instead.</p>
            </div>
          )}

          <button
            onClick={onClose}
            className="rounded-lg border border-white/30 px-5 py-2.5 text-sm font-medium text-white"
          >
            {permissionState === "granted" ? "Cancel" : "Close"}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
