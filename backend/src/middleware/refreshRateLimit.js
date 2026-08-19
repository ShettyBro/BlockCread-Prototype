const AppError = require('../utils/AppError');

// SRS §88.2 only specifies a rate limit for /auth/login ("10 failures/15 minutes per IP
// + login identifier"). POST /auth/refresh has no SRS-specified limit, but is
// unauthenticated and hits the database on every call — leaving it fully uncovered while
// /login and the verification routes are both limited is an inconsistent hardening gap,
// found during the security-hardening pass. A generous per-IP window (well above any
// legitimate refresh-rotation pattern, which happens at most once per access-token expiry)
// closes it without touching the SRS-specified login limit or refresh-token semantics
// themselves. Same in-memory sliding-window approach as loginRateLimit.js (single-
// container prototype, no Redis).
const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 30;

const requestsByIp = new Map();

function pruneOld(timestamps, now) {
  return timestamps.filter((t) => now - t < WINDOW_MS);
}

function checkRefreshRateLimit(req, res, next) {
  const ip = req.ip;
  const now = Date.now();
  const timestamps = pruneOld(requestsByIp.get(ip) || [], now);

  if (timestamps.length >= MAX_REQUESTS) {
    res.setHeader('Retry-After', Math.ceil(WINDOW_MS / 1000));
    next(new AppError('AUTH_TOO_MANY_ATTEMPTS', 'Too many refresh attempts. Try again later.', 429));
    return;
  }

  timestamps.push(now);
  requestsByIp.set(ip, timestamps);
  next();
}

module.exports = { checkRefreshRateLimit };
