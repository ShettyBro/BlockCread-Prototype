/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { memo, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { EditorField } from "./types";
import { SNAP_THRESHOLD } from "./types";

type Handle = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

type Rect = { x: number; y: number; width: number; height: number };

// Every place text ends up (element edges, centers, and the canvas's own 0/0.5/1 lines)
// gets checked as a candidate the dragged/resized box can snap onto.
function collectSnapTargets(others: EditorField[]) {
  const xs = new Set([0, 0.5, 1]);
  const ys = new Set([0, 0.5, 1]);
  for (const f of others) {
    xs.add(f.x);
    xs.add(f.x + f.width / 2);
    xs.add(f.x + f.width);
    ys.add(f.y);
    ys.add(f.y + f.height / 2);
    ys.add(f.y + f.height);
  }
  return { xs: [...xs], ys: [...ys] };
}

function snapValue(value: number, targets: number[]): { value: number; snapped: number | null } {
  for (const t of targets) {
    if (Math.abs(value - t) < SNAP_THRESHOLD) return { value: t, snapped: t };
  }
  return { value, snapped: null };
}

export const FieldBox = memo(function FieldBox({
  field,
  selected,
  canvasRef,
  otherFields,
  minSize,
  label,
  zoom,
  pageAspect,
  onSelect,
  onCommit,
  onGuideChange,
}: {
  field: EditorField;
  selected: boolean;
  zoom: number;
  // widthPx / heightPx of the real certificate page. Fields are stored as normalized
  // 0-1 fractions of each axis independently, so "equal width and height fractions" is
  // only pixel-square when the page itself is square; for A4 (~1.41:1), it isn't.
  // Needed to keep the QR box genuinely square in real pixels, not just in fraction units.
  pageAspect: number;
  canvasRef: RefObject<HTMLDivElement | null>;
  otherFields: EditorField[];
  minSize: number;
  label: string;
  onSelect: (id: string) => void;
  onCommit: (id: string, patch: Partial<EditorField>) => void;
  onGuideChange: (guide: { x: number | null; y: number | null }) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Live values during an interaction: a ref, not state, so a drag/resize never triggers
  // a React re-render; only the final pointerup commits into parent state (and history).
  const live = useRef<Rect>({ x: field.x, y: field.y, width: field.width, height: field.height });

  function applyStyle(r: Rect) {
    const el = boxRef.current;
    if (!el) return;
    el.style.left = `${r.x * 100}%`;
    el.style.top = `${r.y * 100}%`;
    el.style.width = `${r.width * 100}%`;
    el.style.height = `${r.height * 100}%`;
  }

  function startDrag(e: ReactPointerEvent) {
    e.stopPropagation();
    onSelect(field.id);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const canvasRect = canvas.getBoundingClientRect();
    const startPointerX = (e.clientX - canvasRect.left) / canvasRect.width;
    const startPointerY = (e.clientY - canvasRect.top) / canvasRect.height;
    const start: Rect = { ...field };
    live.current = start;
    const { xs, ys } = collectSnapTargets(otherFields);

    function onMove(ev: PointerEvent) {
      const px = (ev.clientX - canvasRect.left) / canvasRect.width;
      const py = (ev.clientY - canvasRect.top) / canvasRect.height;
      let x = Math.min(1 - start.width, Math.max(0, start.x + (px - startPointerX)));
      let y = Math.min(1 - start.height, Math.max(0, start.y + (py - startPointerY)));

      // Check the box's left edge, center, and right edge against every snap target;
      // whichever is closest to a target (and within threshold) wins and pulls the box
      // into alignment. Each candidate must be converted back to a left-edge x once
      // snapped (e.g. a snapped center at v means x = v - width/2).
      const candidatesX = [
        { at: x, toX: (v: number) => v },
        { at: x + start.width / 2, toX: (v: number) => v - start.width / 2 },
        { at: x + start.width, toX: (v: number) => v - start.width },
      ];
      let guideX: number | null = null;
      for (const c of candidatesX) {
        const snapped = snapValue(c.at, xs);
        if (snapped.snapped !== null) {
          x = c.toX(snapped.value);
          guideX = snapped.value;
          break;
        }
      }

      const candidatesY = [
        { at: y, toY: (v: number) => v },
        { at: y + start.height / 2, toY: (v: number) => v - start.height / 2 },
        { at: y + start.height, toY: (v: number) => v - start.height },
      ];
      let guideY: number | null = null;
      for (const c of candidatesY) {
        const snapped = snapValue(c.at, ys);
        if (snapped.snapped !== null) {
          y = c.toY(snapped.value);
          guideY = snapped.value;
          break;
        }
      }

      live.current = { ...start, x, y };
      applyStyle(live.current);
      onGuideChange({ x: guideX, y: guideY });
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      onGuideChange({ x: null, y: null });
      onCommit(field.id, live.current);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startResize(handle: Handle) {
    return (e: ReactPointerEvent) => {
      e.stopPropagation();
      onSelect(field.id);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const canvasRect = canvas.getBoundingClientRect();
      const start: Rect = { ...field };
      const right = start.x + start.width;
      const bottom = start.y + start.height;
      live.current = start;
      const { xs, ys } = collectSnapTargets(otherFields);

      function onMove(ev: PointerEvent) {
        let px = (ev.clientX - canvasRect.left) / canvasRect.width;
        let py = (ev.clientY - canvasRect.top) / canvasRect.height;
        px = Math.min(1, Math.max(0, px));
        py = Math.min(1, Math.max(0, py));

        const snappedX = snapValue(px, xs);
        const snappedY = snapValue(py, ys);
        if (snappedX.snapped !== null) px = snappedX.value;
        if (snappedY.snapped !== null) py = snappedY.value;

        let { x, y, width, height } = start;
        const hasW = handle.includes("w"), hasE = handle.includes("e"), hasN = handle.includes("n"), hasS = handle.includes("s");
        if (hasW) { x = Math.min(px, right - minSize); width = right - x; }
        if (hasE) { width = Math.max(minSize, px - x); }
        if (hasN) { y = Math.min(py, bottom - minSize); height = bottom - y; }
        if (hasS) { height = Math.max(minSize, py - y); }

        if (isVerification) {
          // A QR code is inherently square in real pixels: a non-square box either
          // crops (sharp's default resize fit) or stretches (PDFKit) the actual rendered
          // QR, which is exactly the "zoomed in / distorted QR" bug this locks out at
          // the source. Width/height are normalized fractions of two different axes
          // (page width vs. page height), so "equal fractions" only means pixel-square
          // when the page itself is square; for A4 it isn't, hence pageAspect.
          const isCorner = (hasW || hasE) && (hasN || hasS);
          let sizeW = isCorner ? Math.max(width, height / pageAspect) : hasE || hasW ? width : height / pageAspect;
          sizeW = Math.max(sizeW, minSize, minSize / pageAspect);
          const sizeH = sizeW * pageAspect;
          if (hasW) x = right - sizeW;
          else if (!hasE) x = start.x + (start.width - sizeW) / 2;
          if (hasN) y = bottom - sizeH;
          else if (!hasS) y = start.y + (start.height - sizeH) / 2;
          width = sizeW;
          height = sizeH;
        }

        live.current = { x, y, width, height };
        applyStyle(live.current);
        onGuideChange({ x: hasW || hasE ? (hasW ? x : x + width) : null, y: hasN || hasS ? (hasN ? y : y + height) : null });
      }
      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        onGuideChange({ x: null, y: null });
        onCommit(field.id, live.current);
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };
  }

  const isVerification = field.kind === "verification";
  // Real WYSIWYG: the box shows the field's actual configured font/size/style, scaled by
  // the canvas's current zoom (field.fontSize is a document-pixel value, same unit the
  // real PDF/WebP renderers use), previously hardcoded to a fixed 10px regardless of
  // what was set, so the editor never matched what actually got rendered.
  const textStyle: CSSProperties = isVerification
    ? {}
    : {
        fontSize: Math.max(6, field.fontSize * zoom),
        fontFamily: field.font,
        fontStyle: field.italic ? "italic" : "normal",
        textDecoration: field.underline ? "underline" : "none",
        textAlign: field.alignment === "CENTER" ? "center" : field.alignment === "RIGHT" ? "right" : "left",
      };

  return (
    <div
      ref={boxRef}
      onPointerDown={startDrag}
      className="absolute flex cursor-move items-center justify-center overflow-hidden rounded border select-none"
      style={{
        left: `${field.x * 100}%`,
        top: `${field.y * 100}%`,
        width: `${field.width * 100}%`,
        height: `${field.height * 100}%`,
        zIndex: field.order + (selected ? 100 : 0),
        borderColor: isVerification ? "var(--gold)" : selected ? "var(--accent)" : "color-mix(in srgb, var(--accent) 60%, transparent)",
        borderWidth: selected ? 2 : 1,
        background: isVerification ? "color-mix(in srgb, var(--gold) 18%, transparent)" : "color-mix(in srgb, var(--accent) 14%, transparent)",
        color: isVerification ? "var(--gold)" : "var(--accent)",
        fontSize: isVerification ? "10px" : undefined,
      }}
    >
      <span className="w-full truncate px-1 leading-tight" style={textStyle}>{label}</span>
      {selected &&
        HANDLES.map((h) => (
          <div
            key={h}
            onPointerDown={startResize(h)}
            className="absolute h-2.5 w-2.5 rounded-full border bg-white"
            style={{
              borderColor: "var(--accent)",
              cursor: `${h}-resize`,
              left: h.includes("w") ? -5 : h.includes("e") ? undefined : "50%",
              right: h.includes("e") ? -5 : undefined,
              top: h.includes("n") ? -5 : h.includes("s") ? undefined : "50%",
              bottom: h.includes("s") ? -5 : undefined,
              transform: `translate(${h.includes("w") || h.includes("e") ? 0 : "-50%"}, ${h.includes("n") || h.includes("s") ? 0 : "-50%"})`,
            }}
          />
        ))}
    </div>
  );
});
