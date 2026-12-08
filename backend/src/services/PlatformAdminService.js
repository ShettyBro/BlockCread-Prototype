/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const prisma = require('../lib/prisma');
const { hashPassword } = require('../lib/password');
const { generateTempPassword } = require('../lib/idGen');
const { recordAudit } = require('../lib/audit');
const registry = require('../lib/blockchain/registry');
const AppError = require('../utils/AppError');

// Additive, SUPER_ADMIN-only endpoints backing a real platform dashboard: listing
// institutions/recruiters that already exist (previously only creatable, never
// browsable), suspending/re-activating them, resetting a login's password, and
// read-only platform metrics/audit/system-status. No schema change: every field read
// below already exists. institutions.status/recruiters.status moving off 'ACTIVE'
// already blocks login for every user under that tenant via authService's existing
// resolveUserRole checks, so "revoke an institution" is exactly that toggle.

const SETTABLE_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'];
const ISSUED_CERT_STATUSES = ['ISSUED', 'VALID', 'REVOKED'];

async function listInstitutions() {
  const institutions = await prisma.institutions.findMany({ orderBy: { created_at: 'desc' } });
  if (institutions.length === 0) return [];

  const ids = institutions.map((i) => i.id);
  const [admins, studentCounts, certCounts] = await Promise.all([
    prisma.institution_users.findMany({
      where: { institution_id: { in: ids }, role: 'INSTITUTION_ADMIN' },
      include: { users: true },
    }),
    prisma.students.groupBy({ by: ['institution_id'], where: { institution_id: { in: ids } }, _count: { id: true } }),
    prisma.certificates.groupBy({
      by: ['institution_id'],
      where: { institution_id: { in: ids }, status: { in: ISSUED_CERT_STATUSES } },
      _count: { id: true },
    }),
  ]);

  const adminByInst = new Map(admins.map((a) => [a.institution_id, a]));
  const studentsByInst = new Map(studentCounts.map((s) => [s.institution_id, s._count.id]));
  const certsByInst = new Map(certCounts.map((c) => [c.institution_id, c._count.id]));

  return institutions.map((inst) => {
    const admin = adminByInst.get(inst.id);
    return {
      id: inst.id,
      name: inst.name,
      slug: inst.slug,
      status: inst.status,
      createdAt: inst.created_at,
      adminUserId: admin?.user_id ?? null,
      adminLoginId: admin?.users?.login_id ?? null,
      adminLastLoginAt: admin?.users?.last_login_at ?? null,
      studentCount: studentsByInst.get(inst.id) ?? 0,
      certificatesIssued: certsByInst.get(inst.id) ?? 0,
    };
  });
}

async function listRecruiters() {
  const recruiters = await prisma.recruiters.findMany({ orderBy: { created_at: 'desc' } });
  if (recruiters.length === 0) return [];

  const ids = recruiters.map((r) => r.id);
  const [hrUsers, jobCounts] = await Promise.all([
    prisma.recruiter_users.findMany({ where: { recruiter_id: { in: ids } }, include: { users: true } }),
    prisma.jobs.groupBy({ by: ['recruiter_id'], where: { recruiter_id: { in: ids } }, _count: { id: true } }),
  ]);

  const hrByRecruiter = new Map(hrUsers.map((u) => [u.recruiter_id, u]));
  const jobsByRecruiter = new Map(jobCounts.map((j) => [j.recruiter_id, j._count.id]));

  return recruiters.map((rec) => {
    const hr = hrByRecruiter.get(rec.id);
    return {
      id: rec.id,
      organizationName: rec.organization_name,
      status: rec.status,
      createdAt: rec.created_at,
      hrUserId: hr?.user_id ?? null,
      hrLoginId: hr?.users?.login_id ?? null,
      hrLastLoginAt: hr?.users?.last_login_at ?? null,
      jobCount: jobsByRecruiter.get(rec.id) ?? 0,
    };
  });
}

async function setInstitutionStatus(institutionId, status, actorUserId, req) {
  if (!SETTABLE_STATUSES.includes(status)) {
    throw new AppError('VALIDATION_ERROR', `status must be one of: ${SETTABLE_STATUSES.join(', ')}.`, 400);
  }
  const institution = await prisma.institutions.findUnique({ where: { id: institutionId } });
  if (!institution) throw new AppError('RESOURCE_NOT_FOUND', 'Institution not found.', 404);

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.institutions.update({ where: { id: institutionId }, data: { status } });
    await recordAudit(
      {
        actorType: 'PLATFORM_ADMIN',
        actorId: actorUserId,
        institutionId,
        action: 'INSTITUTION_STATUS_CHANGED',
        entityType: 'institutions',
        entityId: institutionId,
        oldValue: { status: institution.status },
        newValue: { status },
        req,
      },
      tx,
    );
    return result;
  });

  // status != 'ACTIVE' already blocks login for this institution's whole user base via
  // authService.resolveUserRole, but a user currently mid-session keeps their still-valid
  // access token for up to 15 minutes. Revoking sessions here closes that gap
  // immediately rather than waiting for natural token expiry.
  if (status !== 'ACTIVE') {
    const userIds = await prisma.institution_users.findMany({
      where: { institution_id: institutionId },
      select: { user_id: true },
    });
    if (userIds.length) {
      await prisma.user_sessions.updateMany({
        where: { user_id: { in: userIds.map((u) => u.user_id) }, revoked_at: null },
        data: { revoked_at: new Date(), revoked_reason: 'ADMIN_INSTITUTION_STATUS_CHANGE' },
      });
    }
  }

  return { id: updated.id, status: updated.status };
}

async function setRecruiterStatus(recruiterId, status, actorUserId, req) {
  if (!SETTABLE_STATUSES.includes(status)) {
    throw new AppError('VALIDATION_ERROR', `status must be one of: ${SETTABLE_STATUSES.join(', ')}.`, 400);
  }
  const recruiter = await prisma.recruiters.findUnique({ where: { id: recruiterId } });
  if (!recruiter) throw new AppError('RESOURCE_NOT_FOUND', 'Recruiter not found.', 404);

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.recruiters.update({ where: { id: recruiterId }, data: { status } });
    await recordAudit(
      {
        actorType: 'PLATFORM_ADMIN',
        actorId: actorUserId,
        action: 'RECRUITER_STATUS_CHANGED',
        entityType: 'recruiters',
        entityId: recruiterId,
        oldValue: { status: recruiter.status },
        newValue: { status },
        req,
      },
      tx,
    );
    return result;
  });

  if (status !== 'ACTIVE') {
    const userIds = await prisma.recruiter_users.findMany({
      where: { recruiter_id: recruiterId },
      select: { user_id: true },
    });
    if (userIds.length) {
      await prisma.user_sessions.updateMany({
        where: { user_id: { in: userIds.map((u) => u.user_id) }, revoked_at: null },
        data: { revoked_at: new Date(), revoked_reason: 'ADMIN_RECRUITER_STATUS_CHANGE' },
      });
    }
  }

  return { id: updated.id, status: updated.status };
}

// Resets any platform login's password (institution admin, recruiter HR user, student,
// etc.): same mechanics as a self-service password change (revokes every active
// session), except admin-triggered and forcing a reset on next login.
async function resetUserPassword(userId, actorUserId, req) {
  const user = await prisma.users.findUnique({ where: { id: userId } });
  if (!user) throw new AppError('RESOURCE_NOT_FOUND', 'User not found.', 404);

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  await prisma.$transaction([
    prisma.users.update({
      where: { id: userId },
      data: { password_hash: passwordHash, force_password_reset: true },
    }),
    prisma.user_sessions.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: new Date(), revoked_reason: 'ADMIN_PASSWORD_RESET' },
    }),
    prisma.audit_logs.create({
      data: {
        actor_type: 'PLATFORM_ADMIN',
        actor_id: actorUserId,
        action: 'USER_PASSWORD_RESET_BY_ADMIN',
        entity_type: 'users',
        entity_id: userId,
        ip_address: req?.ip ?? null,
        user_agent: req?.headers?.['user-agent'] ?? null,
        request_id: req?.requestId ?? null,
      },
    }),
  ]);

  return { loginId: user.login_id, tempPassword };
}

async function getPlatformMetrics() {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    institutionsByStatus,
    recruitersByStatus,
    studentCount,
    certificatesByStatus,
    verificationsTotal,
    verifications24h,
    verifications30d,
    jobsByStatus,
    zkpByStatus,
    apiClientsActive,
  ] = await Promise.all([
    prisma.institutions.groupBy({ by: ['status'], _count: { id: true } }),
    prisma.recruiters.groupBy({ by: ['status'], _count: { id: true } }),
    prisma.students.count(),
    prisma.certificates.groupBy({ by: ['status'], _count: { id: true } }),
    prisma.verification_logs.count(),
    prisma.verification_logs.count({ where: { created_at: { gt: dayAgo } } }),
    prisma.verification_logs.count({ where: { created_at: { gt: monthAgo } } }),
    prisma.background_jobs.groupBy({ by: ['status'], _count: { id: true } }),
    prisma.zkp_proofs.groupBy({ by: ['status'], _count: { id: true } }),
    prisma.api_clients.count({ where: { status: 'ACTIVE' } }),
  ]);

  const toMap = (rows) => Object.fromEntries(rows.map((r) => [r.status, r._count.id]));

  return {
    institutions: { total: institutionsByStatus.reduce((s, r) => s + r._count.id, 0), byStatus: toMap(institutionsByStatus) },
    recruiters: { total: recruitersByStatus.reduce((s, r) => s + r._count.id, 0), byStatus: toMap(recruitersByStatus) },
    students: { total: studentCount },
    certificates: { total: certificatesByStatus.reduce((s, r) => s + r._count.id, 0), byStatus: toMap(certificatesByStatus) },
    verifications: { total: verificationsTotal, last24h: verifications24h, last30d: verifications30d },
    backgroundJobs: { total: jobsByStatus.reduce((s, r) => s + r._count.id, 0), byStatus: toMap(jobsByStatus) },
    zkpProofs: { total: zkpByStatus.reduce((s, r) => s + r._count.id, 0), byStatus: toMap(zkpByStatus) },
    apiClientsActive,
  };
}

async function getRecentAuditLog(limit = 50) {
  const rows = await prisma.audit_logs.findMany({
    orderBy: { created_at: 'desc' },
    take: Math.min(Number(limit) || 50, 200),
  });
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))];
  const actors = actorIds.length
    ? await prisma.users.findMany({ where: { id: { in: actorIds } }, select: { id: true, login_id: true, display_name: true } })
    : [];
  const actorById = new Map(actors.map((a) => [a.id, a]));

  return rows.map((r) => ({
    id: r.id,
    actorType: r.actor_type,
    actorLoginId: actorById.get(r.actor_id)?.login_id ?? null,
    actorDisplayName: actorById.get(r.actor_id)?.display_name ?? null,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    institutionId: r.institution_id,
    createdAt: r.created_at,
  }));
}

// Real, provider-neutral health signals only: database connectivity/latency, blockchain
// RPC reachability, and this Node process's own uptime/memory. Deliberately does not call
// any cloud-provider-specific API, since this application is meant to stay host-neutral
// and deployable across any Docker-compatible host. Infrastructure-level metrics
// (instance CPU/memory, host environment health) are available for free, zero-code, in
// the hosting platform's own console instead.
async function getSystemStatus() {
  const dbStart = Date.now();
  let database = { reachable: false, latencyMs: null };
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = { reachable: true, latencyMs: Date.now() - dbStart };
  } catch {
    database = { reachable: false, latencyMs: null };
  }

  let blockchain = { reachable: false, blockNumber: null, latencyMs: null };
  try {
    const status = await registry.getChainStatus();
    blockchain = { reachable: true, blockNumber: Number(status.blockNumber), latencyMs: status.latencyMs };
  } catch {
    blockchain = { reachable: false, blockNumber: null, latencyMs: null };
  }

  const mem = process.memoryUsage();
  return {
    database,
    blockchain: {
      ...blockchain,
      network: process.env.POLYGON_NETWORK ?? null,
      chainId: process.env.POLYGON_CHAIN_ID ?? null,
      contractAddress: process.env.POLYGON_CONTRACT_ADDRESS ?? null,
    },
    process: {
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryUsedMb: Math.round(mem.rss / 1024 / 1024),
    },
  };
}

module.exports = {
  listInstitutions,
  listRecruiters,
  setInstitutionStatus,
  setRecruiterStatus,
  resetUserPassword,
  getPlatformMetrics,
  getRecentAuditLog,
  getSystemStatus,
};
