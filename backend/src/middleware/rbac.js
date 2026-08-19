const AppError = require('../utils/AppError');

// SRS §88.3: role list is server-authoritative, resolved at login time only.
function requireRole(...allowedRoles) {
  return function rbacMiddleware(req, res, next) {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      next(new AppError('FORBIDDEN', 'You do not have permission to perform this action.', 403));
      return;
    }
    next();
  };
}

module.exports = { requireRole };
