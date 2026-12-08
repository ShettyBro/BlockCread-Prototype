/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { recordAudit } = require('../lib/audit');
const AppError = require('../utils/AppError');

// Plain SHA-256 (not HMAC) is sufficient here: the secret is high-entropy and
// server-generated, never user-chosen, so there is no rainbow-table/guessing concern
// that would call for a keyed hash. Deliberately not reusing lib/refreshToken.js's
// HMAC(JWT_REFRESH_SECRET) helper, which is keyed for a different secret domain
// (session refresh tokens); conflating the two would tie API client secrets to that
// key's rotation lifecycle for no benefit.
function hashSecret(secret) {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function generateSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

// Both inputs are fixed-length hex-encoded SHA-256 digests, so a length mismatch never
// happens in practice, but the guard keeps timingSafeEqual (which throws on unequal
// buffer lengths) from ever being reachable with attacker-influenced-length input.
function secretHashesMatch(a, b) {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

// POST /api/v1/admin/api-clients: SUPER_ADMIN only, platform-wide.
// trg_validate_api_client_tenant_scope requires exactly one of
// institution_id/recruiter_id to be set to match tenantScope (or neither for
// GLOBAL_PLATFORM); read directly before writing to match it.
async function createApiClient(
  { applicationName, organizationName, contactName, contactEmail, purpose, tenantScope, institutionId, recruiterId, scopes, expiresAt },
  actorUserId,
  req,
) {
  if (!applicationName || !organizationName) {
    throw new AppError('VALIDATION_ERROR', 'applicationName and organizationName are required.', 400);
  }
  if (!Array.isArray(scopes) || scopes.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'At least one scope is required.', 400);
  }

  const resolvedTenantScope = tenantScope || 'GLOBAL_PLATFORM';
  if (resolvedTenantScope === 'INSTITUTION' && !institutionId) {
    throw new AppError('VALIDATION_ERROR', 'institutionId is required for an INSTITUTION-scoped API client.', 400);
  }
  if (resolvedTenantScope === 'RECRUITER' && !recruiterId) {
    throw new AppError('VALIDATION_ERROR', 'recruiterId is required for a RECRUITER-scoped API client.', 400);
  }

  const apiScopeRows = await prisma.api_scopes.findMany({ where: { scope: { in: scopes } } });
  if (apiScopeRows.length !== new Set(scopes).size) {
    throw new AppError('VALIDATION_ERROR', 'One or more requested scopes do not exist.', 400);
  }

  const clientId = `bc_${crypto.randomBytes(16).toString('hex')}`;
  const secret = generateSecret();

  const client = await prisma.$transaction(async (tx) => {
    const created = await tx.api_clients.create({
      data: {
        application_name: applicationName,
        organization_name: organizationName,
        contact_name: contactName || null,
        contact_email: contactEmail || null,
        purpose: purpose || null,
        tenant_scope: resolvedTenantScope,
        institution_id: resolvedTenantScope === 'INSTITUTION' ? institutionId : null,
        recruiter_id: resolvedTenantScope === 'RECRUITER' ? recruiterId : null,
        client_id: clientId,
        client_secret_hash: hashSecret(secret),
        secret_last_rotated_at: new Date(),
        created_by: actorUserId,
        status: 'ACTIVE',
        expires_at: expiresAt ? new Date(expiresAt) : null,
      },
    });

    await tx.api_client_scopes.createMany({
      data: apiScopeRows.map((s) => ({ api_client_id: created.id, scope_id: s.id })),
    });

    await recordAudit(
      {
        actorType: 'PLATFORM_ADMIN',
        actorId: actorUserId,
        action: 'API_CLIENT_CREATED',
        entityType: 'api_clients',
        entityId: created.id,
        newValue: { applicationName, organizationName, tenantScope: resolvedTenantScope, scopes },
        req,
      },
      tx,
    );

    return created;
  });

  // client_secret is returned exactly once, at creation time, and never again
  // (matches the refresh-token/session-secret pattern already used elsewhere: only a
  // hash is ever persisted).
  return { id: client.id, clientId: client.client_id, clientSecret: secret, scopes };
}

// POST /api/v1/admin/api-clients/:id/rotate-secret: SUPER_ADMIN only.
// Old secret is immediately invalid (overwritten, not appended); there is no
// dual-secret grace window in this prototype.
async function rotateSecret(apiClientId, actorUserId, req) {
  const client = await prisma.api_clients.findUnique({ where: { id: apiClientId } });
  if (!client) {
    throw new AppError('RESOURCE_NOT_FOUND', 'API client not found.', 404);
  }

  const secret = generateSecret();
  await prisma.api_clients.update({
    where: { id: apiClientId },
    data: { client_secret_hash: hashSecret(secret), secret_last_rotated_at: new Date() },
  });

  await recordAudit({
    actorType: 'PLATFORM_ADMIN',
    actorId: actorUserId,
    action: 'API_CLIENT_SECRET_ROTATED',
    entityType: 'api_clients',
    entityId: apiClientId,
    req,
  });

  return { id: client.id, clientId: client.client_id, clientSecret: secret };
}

// Used by the partner-API Bearer auth middleware (routes/credentials.js): client sends
// clientId:clientSecret and this resolves + verifies it, mirroring authService.login's
// server-side-only role resolution. The client's tenant/scope context always comes
// from this lookup, never from client-supplied claims.
async function authenticateApiClient(clientId, secret) {
  const client = await prisma.api_clients.findUnique({ where: { client_id: clientId } });
  if (!client || client.status !== 'ACTIVE') {
    return null;
  }
  if (client.expires_at && client.expires_at <= new Date()) {
    return null;
  }
  if (!secretHashesMatch(hashSecret(secret), client.client_secret_hash)) {
    return null;
  }
  const grantedScopes = await prisma.api_client_scopes.findMany({
    where: { api_client_id: client.id },
    include: { api_scopes: true },
  });
  return { client, scopes: grantedScopes.map((s) => s.api_scopes.scope) };
}

// Additive: the admin console could create API clients and rotate their secret, but
// never actually see the ones that already exist, let alone edit or remove one.
async function listApiClients() {
  const clients = await prisma.api_clients.findMany({
    orderBy: { created_at: 'desc' },
    include: { api_client_scopes: { include: { api_scopes: true } } },
  });
  return clients.map((c) => ({
    id: c.id,
    applicationName: c.application_name,
    organizationName: c.organization_name,
    contactName: c.contact_name,
    contactEmail: c.contact_email,
    purpose: c.purpose,
    tenantScope: c.tenant_scope,
    clientId: c.client_id,
    status: c.status,
    expiresAt: c.expires_at,
    createdAt: c.created_at,
    scopes: c.api_client_scopes.map((s) => s.api_scopes.scope),
  }));
}

async function updateApiClient(
  apiClientId,
  { applicationName, organizationName, contactName, contactEmail, purpose, status, expiresAt },
  actorUserId,
  req,
) {
  const client = await prisma.api_clients.findUnique({ where: { id: apiClientId } });
  if (!client) {
    throw new AppError('RESOURCE_NOT_FOUND', 'API client not found.', 404);
  }
  if (status !== undefined && !['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
    throw new AppError('VALIDATION_ERROR', 'status must be one of: ACTIVE, SUSPENDED, REVOKED.', 400);
  }

  const updated = await prisma.api_clients.update({
    where: { id: apiClientId },
    data: {
      ...(applicationName !== undefined ? { application_name: applicationName } : {}),
      ...(organizationName !== undefined ? { organization_name: organizationName } : {}),
      ...(contactName !== undefined ? { contact_name: contactName || null } : {}),
      ...(contactEmail !== undefined ? { contact_email: contactEmail || null } : {}),
      ...(purpose !== undefined ? { purpose: purpose || null } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(expiresAt !== undefined ? { expires_at: expiresAt ? new Date(expiresAt) : null } : {}),
    },
  });

  await recordAudit({
    actorType: 'PLATFORM_ADMIN',
    actorId: actorUserId,
    action: 'API_CLIENT_UPDATED',
    entityType: 'api_clients',
    entityId: apiClientId,
    req,
  });

  return { id: updated.id, status: updated.status, expiresAt: updated.expires_at };
}

// A real DELETE, not just a status flip, only actually possible for a client that was
// never used (api_client_scopes rows are pure join-table rows, always safe to clear
// first; consent_records/credential_disclosure_events/recruiter_verifications etc. are
// real activity history and stay ON DELETE RESTRICT, so a client with any of that
// history can't be hard-deleted: the caller should SUSPEND/REVOKE it via
// updateApiClient instead).
async function deleteApiClient(apiClientId, actorUserId, req) {
  const client = await prisma.api_clients.findUnique({ where: { id: apiClientId } });
  if (!client) {
    throw new AppError('RESOURCE_NOT_FOUND', 'API client not found.', 404);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.api_client_scopes.deleteMany({ where: { api_client_id: apiClientId } });
      await tx.api_clients.delete({ where: { id: apiClientId } });
    });
  } catch (err) {
    if (err.code === 'P2003') {
      throw new AppError(
        'VALIDATION_ERROR',
        'This API client has activity history (consent records, credential requests, or verifications) and cannot be deleted. Set its status to REVOKED instead.',
        409,
      );
    }
    throw err;
  }

  await recordAudit({
    actorType: 'PLATFORM_ADMIN',
    actorId: actorUserId,
    action: 'API_CLIENT_DELETED',
    entityType: 'api_clients',
    entityId: apiClientId,
    req,
  });

  return { id: apiClientId, deleted: true };
}

module.exports = {
  createApiClient,
  rotateSecret,
  authenticateApiClient,
  listApiClients,
  updateApiClient,
  deleteApiClient,
};
