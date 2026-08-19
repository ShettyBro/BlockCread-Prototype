const prisma = require('./prisma');

// SRS §54 / §6.10: important institution, certificate, credential, revocation, login,
// verification and storage operations are logged. audit_logs is append-only (no UPDATE/DELETE
// anywhere in the codebase).
async function recordAudit({ actorType, actorId, institutionId, action, entityType, entityId, oldValue, newValue, req }, tx = prisma) {
  await tx.audit_logs.create({
    data: {
      actor_type: actorType,
      actor_id: actorId ?? null,
      institution_id: institutionId ?? null,
      action,
      entity_type: entityType,
      entity_id: entityId ?? null,
      old_value: oldValue ?? undefined,
      new_value: newValue ?? undefined,
      ip_address: req?.ip ?? null,
      user_agent: req?.headers?.['user-agent'] ?? null,
      request_id: req?.requestId ?? null,
    },
  });
}

module.exports = { recordAudit };
