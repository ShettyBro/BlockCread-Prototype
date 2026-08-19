// Replaces the earlier canvas star-field (rejected as too busy) and the earlier 3-blob
// version (rejected as a muddy wash in dark mode). Two corner blobs now, pushed outside
// the content area so the center of the page stays clean — pure CSS, no per-frame
// JS/canvas loop. Light theme keeps the very faint version already approved; dark theme
// is deliberately more visible. Turns off cleanly under prefers-reduced-motion via the
// animation-duration override already set globally in index.css.
export function AmbientGlow() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="glow-blob glow-blob-a" />
      <div className="glow-blob glow-blob-b" />
    </div>
  );
}
