/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Shared by ArtifactService (real issuance) and PreviewService (both the real-student
// preview and the template-design sample preview): every place that builds a
// fieldValues map for PDFService/WebPService needs the same manual-text merge, since
// both renderers look values up by field.field_key uniformly for every TEXT field,
// manual or data-bound. See TemplateService.createTemplate for why the value lives in
// the formatting JSONB column instead of a dedicated one.
function mergeManualFieldValues(templateFields, fieldValues) {
  const manualEntries = templateFields
    .filter((f) => f.field_type === 'TEXT' && f.input_mode === 'MANUAL')
    .map((f) => [f.field_key, f.formatting?.manualText ?? '']);
  return { ...fieldValues, ...Object.fromEntries(manualEntries) };
}

module.exports = { mergeManualFieldValues };
