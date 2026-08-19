const express = require('express');

const authService = require('../services/AuthService');
const authenticate = require('../middleware/authenticate');
const { checkLoginRateLimit, recordLoginFailure, clearLoginFailures } = require('../middleware/loginRateLimit');
const { checkRefreshRateLimit } = require('../middleware/refreshRateLimit');
const AppError = require('../utils/AppError');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

const REFRESH_COOKIE_NAME = 'blockcred_refresh';
const REFRESH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// sameSite: 'none' (not 'strict') is required for the deployment architecture the
// frontend actually uses — a Vercel-hosted frontend calling an AWS-hosted backend are
// two different registrable domains, and 'strict' silently drops the cookie on every
// cross-site request, breaking the refresh flow entirely with no visible error. 'none'
// requires secure:true (already set) per the cookie spec. CORS_ORIGINS + this backend's
// existing Access-Control-Allow-Credentials:true already restrict which origins can even
// receive the cookie, so this isn't loosening who can use it, only where it's sent from.
function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
    path: '/api/v1/auth',
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
}

router.post('/login', checkLoginRateLimit, async (req, res, next) => {
  try {
    const { loginId, password } = req.body || {};
    if (typeof loginId !== 'string' || typeof password !== 'string' || !loginId || !password) {
      throw new AppError('VALIDATION_ERROR', 'loginId and password are required.', 400);
    }

    const result = await authService.login(loginId, password, req);
    clearLoginFailures(req);
    setRefreshCookie(res, result.refreshToken);
    sendSuccess(res, {
      accessToken: result.accessToken,
      accessTokenExpiresIn: result.accessTokenExpiresIn,
      forcePasswordReset: result.forcePasswordReset,
      user: result.user,
    });
  } catch (err) {
    if (err instanceof AppError && err.code === 'AUTH_INVALID_CREDENTIALS') {
      recordLoginFailure(req);
    }
    next(err);
  }
});

router.post('/refresh', checkRefreshRateLimit, async (req, res, next) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await authService.refresh(rawRefreshToken, req);
    setRefreshCookie(res, result.refreshToken);
    sendSuccess(res, {
      accessToken: result.accessToken,
      accessTokenExpiresIn: result.accessTokenExpiresIn,
    });
  } catch (err) {
    if (err instanceof AppError && (err.code === 'AUTH_SESSION_REUSED' || err.code === 'AUTH_SESSION_EXPIRED')) {
      clearRefreshCookie(res);
    }
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await authService.logout(rawRefreshToken);
    clearRefreshCookie(res);
    sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new AppError('VALIDATION_ERROR', 'currentPassword and newPassword (min 8 chars) are required.', 400);
    }
    await authService.changePassword(req.auth.userId, currentPassword, newPassword);
    clearRefreshCookie(res);
    sendSuccess(res, { passwordChanged: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const profile = await authService.me(req.auth.userId);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', (req, res) => {
  sendSuccess(res, authService.forgotPassword());
});

module.exports = router;
