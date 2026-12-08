/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type Template, type TemplateFieldInput, type TemplateFieldRow, type CertificateType } from "../../api/institution";
import { catalogApi, type CredentialFieldDefinition } from "../../api/catalog";
import { CertificateCanvas } from "../../components/editor/CertificateCanvas";
import { useHistory } from "../../components/editor/useHistory";
import { DATA_FIELDS, FONTS, dataFieldLabel, type EditorField } from "../../components/editor/types";
import { getInstitutionNav } from "./nav";

const NAV_TITLE = "Design a certificate";

const MAX_BYTES = 2 * 1024 * 1024;
const A4_LANDSCAPE_RATIO = 297 / 210;
const A4_PORTRAIT_RATIO = 210 / 297;
const CANVAS_PADDING_PX = 48;

type PngMeta = {
  width: number;
  height: number;
  sizeKb: number;
  orientation: "LANDSCAPE" | "PORTRAIT";
  a4Compatible: boolean;
};

let idCounter = 0;
function newId(prefix: string) {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}`;
}

function num(v: string | number | null | undefined, fallback = 0): number {
  if (v === null || v === undefined) return fallback;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function fieldsFromApi(rows: TemplateFieldRow[]): EditorField[] {
  const qr = rows.find((r) => r.field_type === "QR_CODE");
  const result: EditorField[] = [];
  if (qr) {
    result.push({
      id: "verification",
      kind: "verification",
      inputMode: "MANUAL",
      manualText: "",
      dataSource: "",
      x: num(qr.x),
      y: num(qr.y),
      width: num(qr.width, 0.2),
      height: num(qr.height, 0.2),
      order: 0,
      font: "Helvetica",
      fontSize: 14,
      alignment: "LEFT",
      italic: false,
      underline: false,
    });
  }
  const texts = rows.filter((r) => r.field_type === "TEXT");
  texts.forEach((r, i) => {
    result.push({
      id: r.id,
      kind: "text",
      inputMode: r.input_mode ?? "MANUAL",
      manualText: r.formatting?.manualText ?? "",
      dataSource: r.data_source ?? "",
      x: num(r.x),
      y: num(r.y),
      width: num(r.width, 0.3),
      height: num(r.height, 0.08),
      order: i + 1,
      font: r.font ?? "Helvetica",
      fontSize: num(r.font_size, 16),
      alignment: r.alignment ?? "LEFT",
      italic: r.italic,
      underline: r.underline,
    });
  });
  return result;
}

function toApiFields(fields: EditorField[], credentialIdByKey: Map<string, string>): TemplateFieldInput[] {
  const verification = fields.find((f) => f.kind === "verification")!;
  const apiFields: TemplateFieldInput[] = [
    { fieldKey: "qr_code", fieldType: "QR_CODE", x: verification.x, y: verification.y, width: verification.width, height: verification.height },
    {
      fieldKey: "certificate_id",
      fieldType: "CERTIFICATE_ID",
      x: verification.x,
      y: Math.min(0.96, verification.y + verification.height + 0.02),
      width: verification.width,
      height: 0.04,
    },
  ];
  for (const f of fields.filter((f) => f.kind === "text")) {
    apiFields.push({
      fieldKey: f.inputMode === "DATA_BOUND" ? f.dataSource : f.id,
      fieldType: "TEXT",
      inputMode: f.inputMode,
      x: f.x,
      y: f.y,
      width: f.width,
      height: f.height,
      font: f.font,
      fontSize: f.fontSize,
      alignment: f.alignment,
      italic: f.italic,
      underline: f.underline,
      dataSource: f.inputMode === "DATA_BOUND" ? f.dataSource : undefined,
      manualText: f.inputMode === "MANUAL" ? f.manualText : undefined,
      credentialFieldDefinitionId: f.inputMode === "DATA_BOUND" ? credentialIdByKey.get(f.dataSource) : undefined,
    });
  }
  return apiFields;
}

function findOverlapWarnings(fields: EditorField[]): string[] {
  const verification = fields.find((f) => f.kind === "verification");
  const texts = fields.filter((f) => f.kind === "text");
  const warnings: string[] = [];
  if (verification) {
    for (const t of texts) {
      const overlaps =
        t.x < verification.x + verification.width &&
        t.x + t.width > verification.x &&
        t.y < verification.y + verification.height &&
        t.y + t.height > verification.y;
      if (overlaps) warnings.push(`"${t.inputMode === "MANUAL" ? t.manualText || "A text field" : dataFieldLabel(t.dataSource)}" overlaps the QR/certificate ID group.`);
    }
  }
  return warnings;
}

export default function NewTemplatePage() {
  const { user } = useAuth();
  const { id: resumeId } = useParams<{ id?: string }>();

  const [step, setStep] = useState<"upload" | "design" | "preview" | "done">("upload");
  const [loadingResume, setLoadingResume] = useState(!!resumeId);
  const [name, setName] = useState("");
  const [certificateTypeId, setCertificateTypeId] = useState("");
  const [certificateTypes, setCertificateTypes] = useState<CertificateType[]>([]);
  const [pngFile, setPngFile] = useState<File | null>(null);
  const [pngUrl, setPngUrl] = useState<string | null>(null);
  const [pngMeta, setPngMeta] = useState<PngMeta | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const history = useHistory<EditorField[]>([]);
  const fields = history.value;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.6);
  const [containerWidth, setContainerWidth] = useState(900);

  const [template, setTemplate] = useState<Template | null>(null);
  const [credentialFields, setCredentialFields] = useState<CredentialFieldDefinition[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<"draft" | "preview" | "upload" | null>(null);
  const [activating, setActivating] = useState(false);
  const [confirmingActivate, setConfirmingActivate] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);

  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const textFieldCount = fields.filter((f) => f.kind === "text").length;
  const selected = fields.find((f) => f.id === selectedId) ?? null;
  const usedDataKeys = useMemo(
    () => new Set(fields.filter((f) => f.inputMode === "DATA_BOUND").map((f) => f.dataSource)),
    [fields],
  );
  const overlapWarnings = useMemo(() => findOverlapWarnings(fields), [fields]);

  const credentialIdByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of DATA_FIELDS) {
      const row = credentialFields.find((c) => c.field_key === d.catalogKey);
      if (row) map.set(d.key, row.id);
    }
    return map;
  }, [credentialFields]);

  useEffect(() => {
    catalogApi.credentialFields().then(setCredentialFields).catch(() => {});
    institutionApi.certificateTypes().then((all) => setCertificateTypes(all.filter((t) => t.status === "ACTIVE"))).catch(() => {});
  }, []);

  // Fit-to-page zoom tracks the actual available canvas column width, recomputed on resize,
  // since a fixed zoom constant caused the certificate to render oversized on small screens.
  useEffect(() => {
    if (!canvasWrapRef.current) return;
    const el = canvasWrapRef.current;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setContainerWidth(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [step]);

  function fitZoom() {
    if (!pngMeta) return 0.6;
    const usable = containerWidth - CANVAS_PADDING_PX;
    return Math.max(0.15, Math.min(1.2, usable / pngMeta.width));
  }

  useEffect(() => {
    if (pngMeta && step === "design") setZoom(fitZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pngMeta, containerWidth, step]);

  useEffect(() => () => { if (pngUrl && pngUrl.startsWith("blob:")) URL.revokeObjectURL(pngUrl); }, [pngUrl]);

  // Resume an existing DRAFT: /institution/templates/:id/edit
  useEffect(() => {
    if (!resumeId) return;
    institutionApi
      .template(resumeId)
      .then(async (t) => {
        setTemplate(t);
        setName(t.name);
        const orientation = t.orientation;
        setPngMeta({
          width: t.width_px,
          height: t.height_px,
          sizeKb: 0,
          orientation,
          a4Compatible: true,
        });
        history.set(fieldsFromApi(t.fields));
        if (t.storage_object_id) {
          const { url } = await institutionApi.templateBackgroundUrl(t.id);
          setPngUrl(url);
        }
        setStep("design");
      })
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load this design."))
      .finally(() => setLoadingResume(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId]);

  // Ctrl+Z / Ctrl+Shift+Z for undo/redo, arrow keys to nudge the selected field.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (step !== "design") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
      }
      if (selectedId && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step_ = e.shiftKey ? 0.02 : 0.004;
        const dx = e.key === "ArrowLeft" ? -step_ : e.key === "ArrowRight" ? step_ : 0;
        const dy = e.key === "ArrowUp" ? -step_ : e.key === "ArrowDown" ? step_ : 0;
        history.set(fields.map((f) => (f.id === selectedId ? { ...f, x: Math.min(1 - f.width, Math.max(0, f.x + dx)), y: Math.min(1 - f.height, Math.max(0, f.y + dy)) } : f)));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, selectedId, fields]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setPngMeta(null);
    if (pngUrl && pngUrl.startsWith("blob:")) URL.revokeObjectURL(pngUrl);

    if (file.type !== "image/png") {
      setUploadError("Only PNG files are accepted.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadError(`This file is ${(file.size / (1024 * 1024)).toFixed(2)} MB — the limit is 2 MB.`);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const orientation: "LANDSCAPE" | "PORTRAIT" = img.width >= img.height ? "LANDSCAPE" : "PORTRAIT";
      const ratio = img.width / img.height;
      const target = orientation === "LANDSCAPE" ? A4_LANDSCAPE_RATIO : A4_PORTRAIT_RATIO;
      const a4Compatible = Math.abs(ratio - target) / target <= 0.15;
      setPngMeta({ width: img.width, height: img.height, sizeKb: Math.round(file.size / 1024), orientation, a4Compatible });
      setPngFile(file);
      setPngUrl(objectUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setUploadError("This file couldn't be read as an image — it may be corrupted.");
    };
    img.src = objectUrl;
  }

  // Persists a real DRAFT (template row plus uploaded background) the moment upload
  // finishes, so navigating away and back resumes from Certificate designs instead of starting over.
  async function continueToEditor() {
    if (!pngMeta || !pngFile) return;
    setError(null);
    if (!name.trim()) {
      setError("Give this design a name.");
      return;
    }
    setSavingAction("upload");
    try {
      // Width/height are normalized fractions of different axes, so an equal-fractions
      // default is only pixel-square on a square page. A4 isn't, so heightFraction is
      // derived from widthFraction via the page's real aspect ratio.
      const qrWidthFraction = 0.18;
      const qrHeightFraction = qrWidthFraction * (pngMeta.width / pngMeta.height);
      const initialFields: EditorField[] =
        fields.length > 0
          ? fields
          : [
              {
                id: "verification",
                kind: "verification",
                inputMode: "MANUAL",
                manualText: "",
                dataSource: "",
                x: 0.74,
                y: 0.7,
                width: qrWidthFraction,
                height: qrHeightFraction,
                order: 0,
                font: "Helvetica",
                fontSize: 14,
                alignment: "LEFT",
                italic: false,
                underline: false,
              },
            ];
      history.set(initialFields);

      const created = await institutionApi.createTemplate({
        name,
        certificateTypeId: certificateTypeId || undefined,
        widthPx: pngMeta.width,
        heightPx: pngMeta.height,
        orientation: pngMeta.orientation,
        fields: toApiFields(initialFields, credentialIdByKey),
      });
      const withBackground = await institutionApi.uploadTemplateBackground(created.id, pngFile);
      setTemplate(withBackground);
      setStep("design");
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't save this design.");
    } finally {
      setSavingAction(null);
    }
  }

  function addTextField() {
    if (textFieldCount >= 3) return;
    const id = newId("text");
    const next: EditorField = {
      id,
      kind: "text",
      inputMode: "MANUAL",
      manualText: "",
      dataSource: "",
      x: 0.08,
      y: 0.15 + textFieldCount * 0.14,
      width: 0.4,
      height: 0.1,
      order: fields.length,
      font: "Helvetica",
      fontSize: 16,
      alignment: "LEFT",
      italic: false,
      underline: false,
    };
    history.set([...fields, next]);
    setSelectedId(id);
  }

  function removeField(id: string) {
    history.set(fields.filter((f) => f.id !== id || f.kind === "verification"));
    if (selectedId === id) setSelectedId(null);
  }

  function patchField(id: string, patch: Partial<EditorField>) {
    history.set(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function commitField(id: string, patch: Partial<EditorField>) {
    history.set(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function moveLayer(id: string, direction: 1 | -1) {
    const sorted = [...fields].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((f) => f.id === id);
    const swapIdx = idx + direction;
    if (idx === -1 || swapIdx < 0 || swapIdx >= sorted.length) return;
    [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
    history.set(sorted.map((f, i) => ({ ...f, order: i })));
  }

  async function saveFields() {
    if (!template) return;
    const updated = await institutionApi.replaceTemplateFields(template.id, toApiFields(fields, credentialIdByKey));
    setTemplate(updated);
  }

  async function handleSaveDraft() {
    setError(null);
    setSavedNote(false);
    setSavingAction("draft");
    try {
      await saveFields();
      setSavedNote(true);
      window.setTimeout(() => setSavedNote(false), 2500);
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't save this draft.");
    } finally {
      setSavingAction(null);
    }
  }

  async function handleSaveAndPreview() {
    setError(null);
    if (!template) return;
    setSavingAction("preview");
    try {
      await saveFields();
      const preview = await institutionApi.previewTemplate(template.id);
      setPreviewImage(preview.previewImageBase64);
      setStep("preview");
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't build a preview.");
    } finally {
      setSavingAction(null);
    }
  }

  async function handleActivate() {
    setConfirmingActivate(false);
    if (!template) return;
    setActivating(true);
    setError(null);
    try {
      const updated = await institutionApi.activateTemplate(template.id);
      setTemplate(updated);
      setStep("done");
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't activate — check the verification group and field placement.");
    } finally {
      setActivating(false);
    }
  }

  if (loadingResume) {
    return (
      <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title={NAV_TITLE}>
        <p className="text-sm text-ink-faint">Loading your draft…</p>
      </PortalLayout>
    );
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title={NAV_TITLE}>
      {step === "upload" && (
        <div className="max-w-lg">
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Design name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Semester Certificate v1"
              className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </label>

          <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
            Certificate type (optional)
            <select
              value={certificateTypeId}
              onChange={(e) => setCertificateTypeId(e.target.value)}
              className="rounded-lg border bg-surface-raised px-3 py-2 text-sm"
              style={{ borderColor: "var(--border-strong)" }}
            >
              <option value="">None</option>
              {certificateTypes.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            {certificateTypes.length === 0 && (
              <span className="text-ink-faint">
                No active certificate types yet — set one up under Certificate types first, if you want to tag this design with one.
              </span>
            )}
          </label>

          <p className="mt-6 text-sm text-ink-muted">
            Upload your certificate design — PNG only, up to 2 MB. This is the actual
            background you'll arrange fields on top of next.
          </p>
          <label
            className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-8 text-center"
            style={{ borderColor: "var(--border-strong)", background: "var(--surface-raised)" }}
          >
            <span className="text-sm font-medium">Choose a PNG file</span>
            <span className="text-xs text-ink-faint">or drag one here</span>
            <input type="file" accept="image/png" onChange={handleFileSelect} className="hidden" />
          </label>

          {uploadError && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{uploadError}</p>}

          {pngMeta && pngFile && (
            <div className="mt-4 rounded-xl border p-4 text-xs" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <p className="font-medium text-ink">{pngFile.name}</p>
              <p className="mt-1 text-ink-muted">PNG · {pngMeta.sizeKb} KB · {pngMeta.width}×{pngMeta.height}px</p>
              <p className="mt-1 text-ink-muted">{pngMeta.orientation === "LANDSCAPE" ? "Landscape" : "Portrait"}</p>
              <p className="mt-1" style={{ color: pngMeta.a4Compatible ? "var(--success)" : "var(--warning)" }}>
                {pngMeta.a4Compatible ? "A4-compatible ✓" : "Doesn't closely match A4 proportions — you can still continue, but check it prints correctly."}
              </p>
            </div>
          )}

          {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

          <Button className="mt-5" onClick={continueToEditor} disabled={!pngMeta || !name.trim() || savingAction === "upload"}>
            {savingAction === "upload" ? "Saving…" : "Continue to editor"}
          </Button>
        </div>
      )}

      {step === "design" && pngMeta && (
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" onClick={history.undo} disabled={!history.canUndo}>Undo</Button>
            <Button size="sm" variant="secondary" onClick={history.redo} disabled={!history.canRedo}>Redo</Button>
            <div className="mx-2 h-5 w-px" style={{ background: "var(--border)" }} />
            <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.15, z - 0.1))}>−</Button>
            <span className="text-xs text-ink-muted">{Math.round(zoom * 100)}%</span>
            <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(1.5, z + 0.1))}>+</Button>
            <Button size="sm" variant="secondary" onClick={() => setZoom(fitZoom())}>Fit to page</Button>
            {savedNote && <span className="text-xs" style={{ color: "var(--success)" }}>Draft saved.</span>}
            {error && <p className="text-xs" style={{ color: "var(--danger)" }}>{error}</p>}
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" onClick={handleSaveDraft} disabled={savingAction !== null}>
                {savingAction === "draft" ? "Saving…" : "Save as draft"}
              </Button>
              <Button size="sm" onClick={handleSaveAndPreview} disabled={savingAction !== null}>
                {savingAction === "preview" ? "Saving…" : "Save & preview"}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[220px_1fr_260px]">
            <div className="flex flex-col gap-4">
              <Button size="sm" variant="secondary" onClick={addTextField} disabled={textFieldCount >= 3}>
                Add a text field ({textFieldCount}/3)
              </Button>
              <div>
                <p className="mb-2 text-xs font-medium text-ink-faint uppercase tracking-wide">Layers</p>
                <div className="flex flex-col gap-1.5">
                  {[...fields].sort((a, b) => b.order - a.order).map((f) => (
                    <div
                      key={f.id}
                      onClick={() => setSelectedId(f.id)}
                      className="flex cursor-pointer items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-[11px]"
                      style={{
                        borderColor: f.id === selectedId ? "var(--accent)" : "var(--border)",
                        background: f.id === selectedId ? "color-mix(in srgb, var(--accent) 10%, transparent)" : "transparent",
                      }}
                    >
                      <span className="truncate">
                        {f.kind === "verification" ? "🔒 QR + ID" : f.inputMode === "MANUAL" ? f.manualText || "Text" : dataFieldLabel(f.dataSource)}
                      </span>
                      <span className="flex shrink-0 gap-0.5">
                        <button onClick={(e) => { e.stopPropagation(); moveLayer(f.id, 1); }} className="text-ink-faint hover:text-ink" title="Bring forward">▲</button>
                        <button onClick={(e) => { e.stopPropagation(); moveLayer(f.id, -1); }} className="text-ink-faint hover:text-ink" title="Send backward">▼</button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div ref={canvasWrapRef}>
              <CertificateCanvas
                widthPx={pngMeta.width}
                heightPx={pngMeta.height}
                backgroundUrl={pngUrl}
                fields={fields}
                selectedId={selectedId}
                zoom={zoom}
                onSelect={setSelectedId}
                onCommit={commitField}
              />
              <p className="mt-2 text-[11px] text-ink-faint">
                Drag to move, use the handles to resize. Dashed line marks the safe print
                area. Arrow keys nudge the selected field; hold Shift to move faster.
              </p>
            </div>

            <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              {!selected && <p className="text-xs text-ink-faint">Select a field to edit it.</p>}
              {selected?.kind === "verification" && (
                <div className="text-xs text-ink-muted">
                  <p className="font-medium text-ink">QR + Certificate ID</p>
                  <p className="mt-2 leading-relaxed">
                    Required on every certificate — it can't be removed or separated.
                    Resize freely; it won't shrink past a size that stays reliably
                    scannable.
                  </p>
                </div>
              )}
              {selected?.kind === "text" && (
                <FieldInspector
                  field={selected}
                  usedDataKeys={usedDataKeys}
                  onChange={(patch) => patchField(selected.id, patch)}
                  onDelete={() => removeField(selected.id)}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {step === "preview" && (
        <div className="max-w-2xl">
          <p className="font-display text-lg">Preview</p>
          <p className="mt-1 text-sm text-ink-muted">
            Rendered with sample data — this is not a real student's information.
          </p>
          {overlapWarnings.length > 0 && (
            <div className="mt-3 rounded-lg border p-3 text-xs" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
              {overlapWarnings.map((w) => <p key={w}>{w}</p>)}
            </div>
          )}
          {previewImage && (
            <img
              src={`data:image/webp;base64,${previewImage}`}
              alt="Certificate preview"
              className="mt-4 w-full rounded-xl border shadow-2xl"
              style={{ borderColor: "var(--border-strong)" }}
            />
          )}
          {error && <p className="mt-3 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setStep("design")}>Back to editor</Button>
            <Button onClick={() => setConfirmingActivate(true)} disabled={activating}>
              {activating ? "Activating…" : "Activate this design"}
            </Button>
          </div>
        </div>
      )}

      {step === "done" && template && (
        <div className="max-w-md rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <p className="font-display text-lg" style={{ color: "var(--success)" }}>Design activated</p>
          <p className="mt-2 text-sm text-ink-muted">
            "{template.name}" is ready — it'll show up by name when issuing a certificate.
          </p>
          <div className="mt-4 flex gap-3">
            <Link to="/institution/issue">
              <Button size="sm">Issue a certificate</Button>
            </Link>
            <Link to="/institution/templates">
              <Button size="sm" variant="secondary">Back to designs</Button>
            </Link>
          </div>
        </div>
      )}

      <ConfirmDialog
        request={
          confirmingActivate
            ? {
                title: "Activate this design?",
                message: "This template will become available for certificate issuance. Existing issued certificates are never affected by later template changes.",
                confirmLabel: "Activate",
              }
            : null
        }
        busy={activating}
        onConfirm={handleActivate}
        onCancel={() => setConfirmingActivate(false)}
      />
    </PortalLayout>
  );
}

function FieldInspector({
  field,
  usedDataKeys,
  onChange,
  onDelete,
}: {
  field: EditorField;
  usedDataKeys: Set<string>;
  onChange: (patch: Partial<EditorField>) => void;
  onDelete: () => void;
}) {
  const availableDataFields = DATA_FIELDS.filter((d) => d.key === field.dataSource || !usedDataKeys.has(d.key));

  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center justify-between">
        <p className="font-medium text-ink">Text field</p>
        <button onClick={onDelete} className="text-ink-faint hover:text-ink" title="Delete field">Delete</button>
      </div>

      <div className="flex gap-3">
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={field.inputMode === "MANUAL"} onChange={() => onChange({ inputMode: "MANUAL" })} />
          Manual text
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            checked={field.inputMode === "DATA_BOUND"}
            onChange={() => onChange({ inputMode: "DATA_BOUND", dataSource: field.dataSource || availableDataFields[0]?.key || "" })}
          />
          Existing data
        </label>
      </div>

      {field.inputMode === "MANUAL" ? (
        <input
          value={field.manualText}
          onChange={(e) => onChange({ manualText: e.target.value })}
          placeholder="Text to show"
          className="rounded border bg-surface-raised px-2 py-1.5"
          style={{ borderColor: "var(--border-strong)" }}
        />
      ) : (
        <select
          value={field.dataSource}
          onChange={(e) => onChange({ dataSource: e.target.value })}
          className="rounded border bg-surface-raised px-2 py-1.5"
          style={{ borderColor: "var(--border-strong)" }}
        >
          {availableDataFields.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
        </select>
      )}

      <label className="flex flex-col gap-1">
        Font
        <select
          value={field.font}
          onChange={(e) => onChange({ font: e.target.value })}
          className="rounded border bg-surface-raised px-2 py-1.5"
          style={{ borderColor: "var(--border-strong)" }}
        >
          {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        Font size
        <input
          type="number"
          min={8}
          max={72}
          value={field.fontSize}
          onChange={(e) => onChange({ fontSize: Number(e.target.value) || field.fontSize })}
          className="rounded border bg-surface-raised px-2 py-1.5"
          style={{ borderColor: "var(--border-strong)" }}
        />
      </label>

      <div>
        <p className="mb-1">Alignment</p>
        <div className="flex gap-1.5">
          {(["LEFT", "CENTER", "RIGHT"] as const).map((a) => (
            <button
              key={a}
              onClick={() => onChange({ alignment: a })}
              className="flex-1 rounded border py-1.5"
              style={{ borderColor: field.alignment === a ? "var(--accent)" : "var(--border-strong)", color: field.alignment === a ? "var(--accent)" : "var(--ink-muted)" }}
            >
              {a[0]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-3">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={field.italic} onChange={(e) => onChange({ italic: e.target.checked })} />
          Italic
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={field.underline} onChange={(e) => onChange({ underline: e.target.checked })} />
          Underline
        </label>
      </div>
    </div>
  );
}
