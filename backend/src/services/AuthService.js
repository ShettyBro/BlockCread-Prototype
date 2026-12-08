/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { hashPassword, verifyPassword } = require('../lib/password');
const { signAccessToken, ACCESS_TOKEN_TTL_SECONDS } = require('../lib/jwt');
const {
  generateOpaqueToken,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
  MAX_ACTIVE_SESSIONS,
} = require('../lib/refreshToken');
const AppError = require('../utils/AppError');

// Role is always resolved server-side from the role-linkage tables, never trusted from
// client input.
async function resolveUserRole(userId) {
  const [platformUser, institutionUser, student, recruiterUser] = await Promise.all([
    prisma.platform_users.findUnique({ where: { user_id: userId } }),
    prisma.institution_users.findFirst({ where: { user_id: userId, status: 'ACTIVE' } }),
    prisma.students.findUnique({ where: { user_id: userId } }),
    prisma.recruiter_users.findFirst({ where: { user_id: userId, status: 'ACTIVE' } }),
  ]);

  if (platformUser) {
    return { role: platformUser.role, institutionId: null, recruiterId: null, studentId: null };
  }
  if (institutionUser) {
    const institution = await prisma.institutions.findUnique({ where: { id: institutionUser.institution_id } });
    if (!institution || institution.status !== 'ACTIVE') return null;
    return {
      role: institutionUser.role,
      institutionId: institutionUser.institution_id,
      institutionName: institution.name,
      recruiterId: null,
      studentId: null,
    };
  }
  if (student) {
    const institution = await prisma.institutions.findUnique({ where: { id: student.institution_id } });
    if (!institution || institution.status !== 'ACTIVE') return null;
    return {
      role: 'STUDENT',
      institutionId: student.institution_id,
      institutionName: institution.name,
      recruiterId: null,
      studentId: student.id,
    };
  }
  if (recruiterUser) {
    const recruiter = await prisma.recruiters.findUnique({ where: { id: recruiterUser.recruiter_id } });
    if (!recruiter || recruiter.status !== 'ACTIVE') return null;
    return {
      role: recruiterUser.role,
      institutionId: null,
      recruiterId: recruiterUser.recruiter_id,
      recruiterUserId: recruiterUser.id,
      studentId: null,
    };
  }
  return null;
}

async function recordLoginLog(userId, success, req, failureReason) {
  await prisma.login_logs.create({
    data: {
      user_id: userId,
      success,
      ip_address: req.ip,
      user_agent: req.headers['user-agent'] || null,
      failure_reason: failureReason || null,
      request_id: req.requestId,
    },
  });
}

async function enforceMaxActiveSessions(userId, tokenFamilyId) {
  const activeSessions = await prisma.user_sessions.findMany({
    where: { user_id: userId, revoked_at: null, expires_at: { gt: new Date() } },
    orderBy: { created_at: 'asc' },
  });

  if (activeSessions.length >= MAX_ACTIVE_SESSIONS) {
    const toEvict = activeSessions.slice(0, activeSessions.length - MAX_ACTIVE_SESSIONS + 1);
    await prisma.user_sessions.updateMany({
      where: { id: { in: toEvict.map((s) => s.id) } },
      data: { revoked_at: new Date(), revoked_reason: 'SESSION_LIMIT_EXCEEDED' },
    });
  }
  void tokenFamilyId;
}

async function issueSession(user, roleContext, req) {
  await enforceMaxActiveSessions(user.id);

  const tokenFamilyId = crypto.randomUUID();
  const refreshToken = generateOpaqueToken();

  await prisma.user_sessions.create({
    data: {
      user_id: user.id,
      token_family_id: tokenFamilyId,
      rotation_counter: 0,
      refresh_token_hash: hashToken(refreshToken),
      expires_at: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      ip_address: req.ip,
      user_agent: req.headers['user-agent'] || null,
    },
  });

  const accessToken = signAccessToken({
    sub: user.id,
    role: roleContext.role,
    institutionId: roleContext.institutionId,
    recruiterId: roleContext.recruiterId,
    recruiterUserId: roleContext.recruiterUserId ?? null,
    studentId: roleContext.studentId,
    forcePasswordReset: user.force_password_reset,
  });

  return { accessToken, refreshToken, accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS };
}

async function login(loginId, password, req) {
  const user = await prisma.users.findUnique({ where: { login_id: loginId } });

  if (!user || user.status !== 'ACTIVE') {
    if (user) await recordLoginLog(user.id, false, req, 'INVALID_CREDENTIALS');
    throw new AppError('AUTH_INVALID_CREDENTIALS', 'Invalid login credentials.', 401);
  }

  const passwordOk = await verifyPassword(password, user.password_hash);
  if (!passwordOk) {
    await recordLoginLog(user.id, false, req, 'INVALID_CREDENTIALS');
    throw new AppError('AUTH_INVALID_CREDENTIALS', 'Invalid login credentials.', 401);
  }

  const roleContext = await resolveUserRole(user.id);
  if (!roleContext) {
    await recordLoginLog(user.id, false, req, 'NO_ROLE_ASSIGNMENT');
    throw new AppError('AUTH_INVALID_CREDENTIALS', 'Invalid login credentials.', 401);
  }

  const session = await issueSession(user, roleContext, req);
  await recordLoginLog(user.id, true, req, null);
  await prisma.users.update({ where: { id: user.id }, data: { last_login_at: new Date() } });

  return {
    ...session,
    forcePasswordReset: user.force_password_reset,
    user: { id: user.id, loginId: user.login_id, displayName: user.display_name, ...roleContext },
  };
}

async function refresh(rawRefreshToken, req) {
  if (!rawRefreshToken) {
    throw new AppError('AUTH_SESSION_EXPIRED', 'No refresh session present.', 401);
  }

  const tokenHash = hashToken(rawRefreshToken);
  const session = await prisma.user_sessions.findUnique({ where: { refresh_token_hash: tokenHash } });

  if (!session) {
    throw new AppError('AUTH_SESSION_EXPIRED', 'Session expired or invalid. Please log in again.', 401);
  }

  if (session.revoked_at) {
    // Reuse of an already-rotated-out (or already-revoked) refresh token revokes the
    // whole token family immediately.
    await prisma.$transaction([
      prisma.user_sessions.update({
        where: { id: session.id },
        data: { reuse_detected_at: new Date() },
      }),
      prisma.user_sessions.updateMany({
        where: { token_family_id: session.token_family_id, revoked_at: null },
        data: { revoked_at: new Date(), revoked_reason: 'REUSE_DETECTED' },
      }),
    ]);
    await prisma.audit_logs.create({
      data: {
        actor_type: 'SYSTEM',
        actor_id: session.user_id,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        entity_type: 'user_sessions',
        entity_id: session.id,
        ip_address: req.ip,
        user_agent: req.headers['user-agent'] || null,
        request_id: req.requestId,
      },
    });
    throw new AppError('AUTH_SESSION_REUSED', 'Session security issue detected. Please log in again.', 401);
  }

  if (session.expires_at <= new Date()) {
    throw new AppError('AUTH_SESSION_EXPIRED', 'Session expired. Please log in again.', 401);
  }

  const user = await prisma.users.findUnique({ where: { id: session.user_id } });
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError('AUTH_SESSION_EXPIRED', 'Session expired or invalid. Please log in again.', 401);
  }

  const roleContext = await resolveUserRole(user.id);
  if (!roleContext) {
    throw new AppError('AUTH_SESSION_EXPIRED', 'Session expired or invalid. Please log in again.', 401);
  }

  const newRefreshToken = generateOpaqueToken();

  await prisma.$transaction([
    prisma.user_sessions.update({
      where: { id: session.id },
      data: { revoked_at: new Date(), revoked_reason: 'ROTATED', last_used_at: new Date() },
    }),
    prisma.user_sessions.create({
      data: {
        user_id: user.id,
        token_family_id: session.token_family_id,
        rotation_counter: session.rotation_counter + 1,
        refresh_token_hash: hashToken(newRefreshToken),
        expires_at: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        ip_address: req.ip,
        user_agent: req.headers['user-agent'] || null,
      },
    }),
  ]);

  const accessToken = signAccessToken({
    sub: user.id,
    role: roleContext.role,
    institutionId: roleContext.institutionId,
    recruiterId: roleContext.recruiterId,
    recruiterUserId: roleContext.recruiterUserId ?? null,
    studentId: roleContext.studentId,
    forcePasswordReset: user.force_password_reset,
  });

  return { accessToken, refreshToken: newRefreshToken, accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS };
}

async function logout(rawRefreshToken) {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await prisma.user_sessions.updateMany({
    where: { refresh_token_hash: tokenHash, revoked_at: null },
    data: { revoked_at: new Date(), revoked_reason: 'LOGOUT' },
  });
}

async function changePassword(userId, currentPassword, newPassword) {
  const user = await prisma.users.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError('AUTH_INVALID_CREDENTIALS', 'Invalid credentials.', 401);
  }

  const currentOk = await verifyPassword(currentPassword, user.password_hash);
  if (!currentOk) {
    throw new AppError('AUTH_INVALID_CREDENTIALS', 'Current password is incorrect.', 401);
  }

  const newHash = await hashPassword(newPassword);

  // Password reset revokes all active refresh sessions.
  await prisma.$transaction([
    prisma.users.update({
      where: { id: userId },
      data: { password_hash: newHash, force_password_reset: false },
    }),
    prisma.user_sessions.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: new Date(), revoked_reason: 'PASSWORD_CHANGED' },
    }),
  ]);
}

async function me(userId) {
  const user = await prisma.users.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError('AUTH_SESSION_EXPIRED', 'Session expired or invalid. Please log in again.', 401);
  }
  const roleContext = await resolveUserRole(user.id);
  return {
    id: user.id,
    loginId: user.login_id,
    displayName: user.display_name,
    email: user.email,
    forcePasswordReset: user.force_password_reset,
    ...roleContext,
  };
}

// No OTP/email reset in this prototype. Always returns the same generic
// contact-administrator instruction regardless of whether the login identifier
// exists, to avoid account enumeration.
function forgotPassword() {
  return {
    message:
      'Password reset is handled by your administrator in this prototype. Students, Academic ' +
      'Managers, and Placement Officers should contact their Institution Admin; Institution ' +
      'Admins and Recruiters should contact the Super Admin.',
  };
}

module.exports = {
  resolveUserRole,
  login,
  refresh,
  logout,
  changePassword,
  me,
  forgotPassword,
};
