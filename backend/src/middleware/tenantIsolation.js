const AppError = require('../utils/AppError');

// SRS §77.8: "client-supplied institution IDs are never trusted as tenant authority."
// Use this whenever a route path/body carries an institutionId that must match the
// authenticated user's own institution (unless they are SUPER_ADMIN, who is platform-scoped).
function requireOwnInstitution(getRequestedInstitutionId) {
  return function tenantIsolationMiddleware(req, res, next) {
    if (req.auth.role === 'SUPER_ADMIN') {
      next();
      return;
    }
    const requestedId = getRequestedInstitutionId(req);
    if (!req.auth.institutionId || req.auth.institutionId !== requestedId) {
      next(new AppError('TENANT_ACCESS_DENIED', 'You do not have access to this institution.', 403));
      return;
    }
    next();
  };
}

module.exports = { requireOwnInstitution };
