const AppError = require('../utils/AppError');

// Added post-M9 audit: the partner routes (routes/credentials.js) had no rate limiting at
// all, unlike login (loginRateLimit.js) and public verification (verificationRateLimit.js)
// — a real gap, since ZKP proof generation is CPU-expensive (30-90s measured live,
// ZKPService.js) and a scoped-but-compromised or simply careless API client could hammer
// it with no backpressure. Same in-memory sliding-window approach as the other two
// limiters, for the same reason (single-container prototype, no Redis), keyed on
// `req.apiClient.id` (set by `requireApiClientScope`, which must run before this
// middleware on every route it's applied to) rather than IP, since these are
// authenticated, scoped, machine-to-machine callers, not anonymous browsers.
const windows = new Map(); // label -> Map<apiClientId, timestamps[]>

function prune(timestamps, windowMs, now) {
  return timestamps.filter((t) => now - t < windowMs);
}

// windowMs/max are per (label, key). `keyFn` defaults to the partner-API-client id but
// can be overridden (e.g. req.auth.recruiterUserId) for a same-cost-shape route reached
// through a different auth middleware — the recruiter-initiated ZKP proof request
// (routes/recruiter.js) hits the exact same expensive ZKPService.generateAndVerifyProof
// call the partner /zkp route does, so it gets the same budget here.
function createPartnerRateLimit(label, windowMs, max, keyFn = (req) => req.apiClient?.id) {
  if (!windows.has(label)) windows.set(label, new Map());
  const byClient = windows.get(label);

  return function partnerRateLimit(req, res, next) {
    const clientId = keyFn(req);
    if (!clientId) {
      // Whichever auth middleware sits in front of this on a given route (apiClientAuth
      // or authenticate) always runs first and would already have rejected the request
      // if identity was missing — this is defense-in-depth, not a real reachable path.
      next(new AppError('AUTH_SESSION_EXPIRED', 'Authentication required.', 401));
      return;
    }

    const now = Date.now();
    const timestamps = prune(byClient.get(clientId) || [], windowMs, now);
    if (timestamps.length >= max) {
      res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
      next(new AppError('RATE_LIMITED', 'Too many requests to this endpoint. Try again later.', 429));
      return;
    }

    timestamps.push(now);
    byClient.set(clientId, timestamps);
    next();
  };
}

module.exports = { createPartnerRateLimit };
