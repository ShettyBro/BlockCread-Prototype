/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');

// Additive endpoints supporting real (never fabricated) counts on the frontend
// hero/dashboard. Existing endpoints and their behavior are unchanged: these are pure
// additions, read-only, no new tables, no schema change.

// "Issued" here means the certificate has actually left DRAFT/GENERATING/FAILED and has
// (or had) a real signed/anchored version: ISSUED, VALID, and REVOKED all count (a
// revoked certificate was still genuinely issued at some point); DRAFT/GENERATING/FAILED
// do not, since no real credential exists yet (or ever, for FAILED).
const ISSUED_STATUSES = ['ISSUED', 'VALID', 'REVOKED'];

// Platform-wide, public: no tenant-scoped data, only aggregate counts (no institution
// name, no student data). Safe to expose without authentication for the landing page.
async function getPublicStats() {
  const [certificatesIssued, verificationsPerformed, verificationsLast30Days] = await Promise.all([
    prisma.certificates.count({ where: { status: { in: ISSUED_STATUSES } } }),
    prisma.verification_logs.count(),
    prisma.verification_logs.count({ where: { created_at: { gt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
  ]);
  return { certificatesIssued, verificationsPerformed, verificationsLast30Days };
}

// Institution-scoped: req.auth.institutionId only, never a client-supplied institution
// ID (same tenant-isolation discipline as every other institution/* route).
async function getInstitutionStats(institutionId) {
  const [students, certificatesIssued, activeTemplates, versionIds] = await Promise.all([
    prisma.students.count({ where: { institution_id: institutionId } }),
    prisma.certificates.count({ where: { institution_id: institutionId, status: { in: ISSUED_STATUSES } } }),
    prisma.certificate_templates.count({ where: { institution_id: institutionId, status: 'ACTIVE' } }),
    // certificate_versions' relation to certificates is Prisma-disambiguated with a long
    // auto-generated name (this table has two relations to certificate_versions), so a
    // single nested-filter count would need that exact generated name, so two plain
    // queries here are simpler and don't depend on remembering it.
    prisma.certificate_versions.findMany({
      where: { certificates_certificate_versions_certificate_idTocertificates: { institution_id: institutionId } },
      select: { id: true },
    }),
  ]);
  const verifications = versionIds.length
    ? await prisma.verification_logs.count({ where: { certificate_version_id: { in: versionIds.map((v) => v.id) } } })
    : 0;
  return { students, certificatesIssued, activeTemplates, verifications };
}

module.exports = { getPublicStats, getInstitutionStats };
