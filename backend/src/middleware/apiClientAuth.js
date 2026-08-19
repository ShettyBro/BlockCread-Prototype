const APIClientService = require('../services/APIClientService');
const AppError = require('../utils/AppError');

// SRS §87.8 (partner APIs) specifies the exact paths and required scope per endpoint but
// never the exact Bearer token encoding for API clients (unlike user JWTs, which have a
// fully specified login/refresh flow — SRS §88). `Authorization: Bearer <clientId>:<clientSecret>`
// is the minimum reasonable decision: it reuses the standard Bearer scheme already used
// everywhere else in this codebase (middleware/authenticate.js) rather than inventing a
// new header, and needs no new token-issuance endpoint beyond what admin/api-clients
// already returns at creation/rotation time.
//
// requiredScope: a credential_scope enum value the caller's api_client_scopes must include.
function requireApiClientScope(requiredScope) {
  return async function apiClientAuthMiddleware(req, res, next) {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        throw new AppError('AUTH_SESSION_EXPIRED', 'Authentication required.', 401);
      }
      const token = header.slice('Bearer '.length);
      const separatorIndex = token.indexOf(':');
      if (separatorIndex === -1) {
        throw new AppError('AUTH_INVALID_CREDENTIALS', 'Invalid API client credentials.', 401);
      }
      const clientId = token.slice(0, separatorIndex);
      const secret = token.slice(separatorIndex + 1);

      const result = await APIClientService.authenticateApiClient(clientId, secret);
      if (!result) {
        throw new AppError('AUTH_INVALID_CREDENTIALS', 'Invalid API client credentials.', 401);
      }
      if (!result.scopes.includes(requiredScope)) {
        // SRS §87.12's frozen catalog has a scope-specific code for exactly this — using
        // it instead of the generic FORBIDDEN lets a partner integrator distinguish "wrong
        // scope granted" from every other authorization failure programmatically.
        throw new AppError('INSUFFICIENT_SCOPE', 'This API client is not granted the required scope.', 403);
      }

      req.apiClient = { id: result.client.id, clientId: result.client.client_id, scopes: result.scopes, tenantScope: result.client.tenant_scope, institutionId: result.client.institution_id, recruiterId: result.client.recruiter_id };
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { requireApiClientScope };
