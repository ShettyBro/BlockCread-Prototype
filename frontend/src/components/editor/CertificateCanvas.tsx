/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useRef, useState } from "react";
import { FieldBox } from "./FieldBox";
import { dataFieldLabel, MIN_QR_SIZE, MIN_TEXT_SIZE, type EditorField } from "./types";

export function CertificateCanvas({
  widthPx,
  heightPx,
  backgroundUrl,
  fields,
  selectedId,
  zoom,
  onSelect,
  onCommit,
}: {
  widthPx: number;
  heightPx: number;
  backgroundUrl: string | null;
  fields: EditorField[];
  selectedId: string | null;
  zoom: number;
  onSelect: (id: string | null) => void;
  onCommit: (id: string, patch: Partial<EditorField>) => void;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [guide, setGuide] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  return (
    <div className="overflow-auto rounded-xl border" style={{ borderColor: "var(--border-strong)", background: "var(--bg)", maxHeight: "75vh" }}>
      <div style={{ width: `${widthPx * zoom}px`, padding: "24px" }}>
        <div
          ref={canvasRef}
          onPointerDown={() => onSelect(null)}
          className="relative select-none rounded-lg border shadow-2xl"
          style={{
            width: `${widthPx * zoom}px`,
            height: `${heightPx * zoom}px`,
            borderColor: "var(--border-strong)",
            background: backgroundUrl ? undefined : "var(--surface-raised)",
            backgroundImage: backgroundUrl ? `url(${backgroundUrl})` : undefined,
            backgroundSize: "100% 100%",
          }}
        >
          {/* Safe-area indicator: a 4% inset margin, matching typical print-safe bleed. */}
          <div
            className="pointer-events-none absolute inset-[4%] rounded border border-dashed opacity-40"
            style={{ borderColor: "var(--ink-faint)" }}
          />

          {guide.x !== null && (
            <div className="pointer-events-none absolute top-0 bottom-0 w-px" style={{ left: `${guide.x * 100}%`, background: "var(--danger)" }} />
          )}
          {guide.y !== null && (
            <div className="pointer-events-none absolute right-0 left-0 h-px" style={{ top: `${guide.y * 100}%`, background: "var(--danger)" }} />
          )}

          {[...fields]
            .sort((a, b) => a.order - b.order)
            .map((f) => (
              <FieldBox
                key={f.id}
                field={f}
                selected={f.id === selectedId}
                canvasRef={canvasRef}
                otherFields={fields.filter((o) => o.id !== f.id)}
                minSize={f.kind === "verification" ? MIN_QR_SIZE : MIN_TEXT_SIZE}
                zoom={zoom}
                pageAspect={widthPx / heightPx}
                label={
                  f.kind === "verification"
                    ? "QR + Certificate ID"
                    : f.inputMode === "MANUAL"
                      ? f.manualText || "Manual text"
                      : dataFieldLabel(f.dataSource)
                }
                onSelect={onSelect}
                onCommit={onCommit}
                onGuideChange={setGuide}
              />
            ))}
        </div>
      </div>
    </div>
  );
}
