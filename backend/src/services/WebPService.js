/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const sharp = require('sharp');

// Renders a watermarked preview image for the public verification page. Rendered
// directly from the same template + field data as the PDF (via sharp SVG-overlay
// compositing) rather than rasterizing the generated PDF's first page, avoiding a
// dependency on an external PDF-rasterization toolchain (Ghostscript/ImageMagick)
// that doesn't suit a minimal Docker image.

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

// librsvg (via sharp/libvips) rasterizes SVG <text> against system fontconfig fonts.
// The Docker image only has fontconfig + Liberation installed (see Dockerfile), so any
// editor-selected family must map onto one of those two actually-installed families
// (matches PDFService.js's own FONT_FAMILY fallback mapping for the same set of choices).
const SVG_FONT_FAMILY = {
  'Times New Roman': 'Liberation Serif',
  Georgia: 'Liberation Serif',
  Arial: 'Liberation Sans',
  Helvetica: 'Liberation Sans',
  Roboto: 'Liberation Sans',
};

// Matches PDFService.js's CERTIFICATE_ID_COLOR and the frontend's --gold design token:
// fixed regardless of template design/background, with a thin dark stroke so it stays
// legible even against a light or busy template (a plain black fill, used previously,
// disappeared entirely on dark-background templates since verifiers need this text to
// look the certificate up).
const CERTIFICATE_ID_COLOR = '#D4AF37';

function buildTextOverlaySvg(widthPx, heightPx, templateFields, fieldValues, certificateId) {
  // Same reasoning as PDFService.js's certificateIdFontSize: the certificate ID text
  // scales off the QR code's actual rendered size and is always centered in its own
  // field box, instead of a small fixed/default font size at whatever alignment the
  // field happened to be saved with.
  const qrField = templateFields.find((f) => f.field_type === 'QR_CODE');
  const qrSizePx = qrField
    ? Math.min(
        qrField.width !== null && qrField.width !== undefined ? Number(qrField.width) * widthPx : Infinity,
        qrField.height !== null && qrField.height !== undefined ? Number(qrField.height) * heightPx : Infinity,
      )
    : undefined;
  const certificateIdFontSize = qrSizePx && Number.isFinite(qrSizePx) ? Math.max(10, Math.round(qrSizePx * 0.16)) : 14;

  const texts = templateFields
    .filter((f) => f.field_type !== 'QR_CODE' && f.field_type !== 'IMAGE')
    .map((field) => {
      const isCertId = field.field_type === 'CERTIFICATE_ID';
      const fontSize = isCertId ? certificateIdFontSize : field.font_size ? Number(field.font_size) : 14;
      const x = Number(field.x) * widthPx;
      const y = Number(field.y) * heightPx + fontSize; // baseline offset
      const value = isCertId ? certificateId : fieldValues[field.field_key];
      if (value === undefined || value === null) return '';
      const fontFamily = SVG_FONT_FAMILY[field.font] || 'Liberation Sans';
      const style = field.italic ? 'italic' : 'normal';
      const decoration = field.underline ? 'underline' : 'none';
      const fill = isCertId ? CERTIFICATE_ID_COLOR : '#000000';
      const stroke = isCertId ? ' stroke="#1a1400" stroke-width="0.6" paint-order="stroke"' : '';
      const textAnchor = isCertId || field.alignment === 'CENTER' ? 'middle' : field.alignment === 'RIGHT' ? 'end' : 'start';
      const anchorX = textAnchor === 'middle' ? x + (field.width ? (Number(field.width) * widthPx) / 2 : 0) : textAnchor === 'end' ? x + (field.width ? Number(field.width) * widthPx : 0) : x;
      return `<text x="${anchorX}" y="${y}" font-family="${fontFamily}" font-size="${fontSize}" font-style="${style}" text-decoration="${decoration}" text-anchor="${textAnchor}" fill="${fill}"${stroke}>${escapeXml(value)}</text>`;
    })
    .join('\n');

  return Buffer.from(
    `<svg width="${widthPx}" height="${heightPx}" xmlns="http://www.w3.org/2000/svg">${texts}</svg>`,
  );
}

// The verification WebP carries a visible "VERIFICATION COPY" watermark (distinct
// from the canonical PDF) so it is never mistaken for the official artifact.
function buildWatermarkSvg(widthPx, heightPx) {
  const fontSize = Math.round(Math.min(widthPx, heightPx) * 0.08);
  return Buffer.from(`
    <svg width="${widthPx}" height="${heightPx}" xmlns="http://www.w3.org/2000/svg">
      <text x="50%" y="50%" font-size="${fontSize}" fill="rgba(200,0,0,0.35)"
            text-anchor="middle" dominant-baseline="middle"
            transform="rotate(-30 ${widthPx / 2} ${heightPx / 2})">VERIFICATION COPY</text>
    </svg>
  `);
}

// backgroundPngBuffer is optional: see PDFService.js for why (no live storage
// credentials in this environment yet). qrPngBuffer is composited at the template's
// QR_CODE field position so the preview visually matches the canonical PDF.
// includeWatermark defaults to true (the real, public-verification-page WebP always
// carries it), explicitly false for a pre-issuance preview, which exists to show the
// institution admin what the certificate will actually look like once issued
// (print-ready, same as the canonical PDF), not what a public verifier sees.
async function renderVerificationWebp({ template, templateFields, fieldValues, certificateId, qrPngBuffer, backgroundPngBuffer, includeWatermark = true }) {
  const widthPx = Number(template.width_px);
  const heightPx = Number(template.height_px);

  const base = backgroundPngBuffer
    ? sharp(backgroundPngBuffer).resize(widthPx, heightPx)
    : sharp({ create: { width: widthPx, height: heightPx, channels: 3, background: '#ffffff' } });

  const textOverlay = buildTextOverlaySvg(widthPx, heightPx, templateFields, fieldValues, certificateId);
  const composites = [{ input: textOverlay }];
  if (includeWatermark) {
    composites.push({ input: buildWatermarkSvg(widthPx, heightPx) });
  }

  const qrField = templateFields.find((f) => f.field_type === 'QR_CODE');
  if (qrPngBuffer && qrField) {
    const qrWidth = qrField.width ? Math.round(Number(qrField.width) * widthPx) : undefined;
    const qrHeight = qrField.height ? Math.round(Number(qrField.height) * heightPx) : undefined;
    // fit: 'contain' (not sharp's default 'cover') so a non-square saved field never
    // crops/zooms into the QR pattern: it letterboxes within the box instead, which
    // still scans correctly. A genuinely square field (the editor now enforces this for
    // any template designed after 2026-08-19) never needs the letterbox at all.
    const resizedQr =
      qrWidth && qrHeight
        ? await sharp(qrPngBuffer)
            .resize(qrWidth, qrHeight, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
            .toBuffer()
        : qrPngBuffer;
    composites.push({
      input: resizedQr,
      left: Math.round(Number(qrField.x) * widthPx),
      top: Math.round(Number(qrField.y) * heightPx),
    });
  }

  return base.composite(composites).webp({ quality: 85 }).toBuffer();
}

module.exports = { renderVerificationWebp };
