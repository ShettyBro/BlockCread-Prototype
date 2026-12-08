/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const PDFDocument = require('pdfkit');
const AppError = require('../utils/AppError');

// 2,097,152 bytes (2 MiB) hard limit. Fail with CERTIFICATE_ARTIFACT_TOO_LARGE: never
// silently degrade quality to fit.
const MAX_ARTIFACT_BYTES = 2097152;

// pdfkit ships only the 14 standard PDF fonts; Georgia/Roboto have no built-in
// equivalent, so the nearest standard-font family is used. A real Georgia/Roboto TTF
// can be registered later without changing this module's public contract.
const FONT_FAMILY = {
  'Times New Roman': 'Times',
  Georgia: 'Times',
  Arial: 'Helvetica',
  Helvetica: 'Helvetica',
  Roboto: 'Helvetica',
};
const ITALIC_VARIANT = { Times: 'Times-Italic', Helvetica: 'Helvetica-Oblique' };
const ROMAN_VARIANT = { Times: 'Times-Roman', Helvetica: 'Helvetica' };

// Matches the frontend's --gold design token family (index.css) so the certificate ID
// reads as the same "gold" across the PDF, the WebP verification preview, and the UI.
const CERTIFICATE_ID_COLOR = '#D4AF37';

// Renders a certificate PDF from a template's field layout + resolved field values.
// backgroundPngBuffer is optional: the actual template PNG upload/storage path
// (Filebase/R2 credentials) is not live-tested in this environment; when absent, the
// certificate renders on a blank page of the template's declared dimensions so the
// layout/text/QR/2MB-limit logic is still exercised and testable.
//
// templateFields: array of template_fields rows (x/y/width/height are 0-1 fractions
// of width_px/height_px per the DB CHECK constraints).
// fieldValues: map of field_key -> string, for TEXT/DATE/NUMBER fields.
// qrPngBuffer: PNG buffer from QRService, placed at the QR_CODE field's position.
async function renderCertificatePdf({ template, templateFields, fieldValues, qrPngBuffer, certificateId, backgroundPngBuffer }) {
  const widthPx = Number(template.width_px);
  const heightPx = Number(template.height_px);

  const doc = new PDFDocument({ size: [widthPx, heightPx], margin: 0 });
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  const donePromise = new Promise((resolve, reject) => {
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  if (backgroundPngBuffer) {
    doc.image(backgroundPngBuffer, 0, 0, { width: widthPx, height: heightPx });
  } else {
    doc.rect(0, 0, widthPx, heightPx).fill('#ffffff');
  }

  // The certificate ID's own font size scales off the QR code's actual rendered size
  // instead of a fixed 10pt. Previously unreadably small and left-aligned regardless of
  // how large the QR code was placed, with no relationship between the two even though
  // they're meant to read as one verification unit.
  const qrField = templateFields.find((f) => f.field_type === 'QR_CODE');
  const qrSizePx = qrField
    ? Math.min(
        qrField.width !== null ? Number(qrField.width) * widthPx : Infinity,
        qrField.height !== null ? Number(qrField.height) * heightPx : Infinity,
      )
    : undefined;
  const certificateIdFontSize = qrSizePx && Number.isFinite(qrSizePx) ? Math.max(10, Math.round(qrSizePx * 0.16)) : 12;

  for (const field of templateFields) {
    const x = Number(field.x) * widthPx;
    const y = Number(field.y) * heightPx;
    const w = field.width !== null ? Number(field.width) * widthPx : undefined;
    const h = field.height !== null ? Number(field.height) * heightPx : undefined;

    if (field.field_type === 'QR_CODE') {
      // A QR code is inherently square; PDFKit's image stretches to fill exactly
      // whatever width/height are given, which distorts the actual QR pattern if a
      // saved field isn't square (the editor now enforces square QR fields going
      // forward, but this keeps already-saved non-square fields readable too).
      // Centering a square image sized to the smaller dimension avoids that
      // distortion entirely.
      if (qrPngBuffer) {
        const size = w !== undefined && h !== undefined ? Math.min(w, h) : (w ?? h);
        const offsetX = w !== undefined ? (w - size) / 2 : 0;
        const offsetY = h !== undefined ? (h - size) / 2 : 0;
        doc.image(qrPngBuffer, x + offsetX, y + offsetY, { width: size, height: size });
      }
      continue;
    }
    if (field.field_type === 'CERTIFICATE_ID') {
      // Fixed gold, regardless of template design/background: this is the one piece of
      // text a verifier must always be able to read to look the certificate up, so it
      // can't inherit a template author's text color and risk disappearing against a
      // dark or busy background the way a hardcoded black previously did.
      doc
        .fillColor(CERTIFICATE_ID_COLOR)
        .fontSize(certificateIdFontSize)
        .font('Helvetica')
        .text(certificateId, x, y, { width: w, align: 'center' });
      continue;
    }

    const value = fieldValues[field.field_key];
    if (value === undefined || value === null) continue;

    const family = FONT_FAMILY[field.font] || 'Helvetica';
    doc.fillColor('#000000');
    doc.font(field.italic ? ITALIC_VARIANT[family] : ROMAN_VARIANT[family]);
    doc.fontSize(field.font_size ? Number(field.font_size) : 12);
    doc.text(String(value), x, y, {
      width: w,
      height: h,
      align: field.alignment || 'left',
      underline: field.underline || false,
    });
  }

  doc.end();
  await donePromise;

  const pdfBuffer = Buffer.concat(chunks);
  if (pdfBuffer.length > MAX_ARTIFACT_BYTES) {
    throw new AppError(
      'CERTIFICATE_ARTIFACT_TOO_LARGE',
      `Generated certificate PDF is ${pdfBuffer.length} bytes, exceeding the ${MAX_ARTIFACT_BYTES}-byte limit.`,
      422,
    );
  }
  return pdfBuffer;
}

module.exports = { renderCertificatePdf, MAX_ARTIFACT_BYTES };
