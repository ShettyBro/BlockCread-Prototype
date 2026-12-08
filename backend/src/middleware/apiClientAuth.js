/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const APIClientService = require('../services/APIClientService');
const AppError = require('../utils/AppError');

// API clients authenticate as Authorization: Bearer <clientId>:<clientSecret>, reusing
// the same Bearer scheme as user JWTs instead of a new header.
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
        // Its own error code so a partner integrator can tell "wrong scope" apart
        // from other auth failures, instead of a generic FORBIDDEN.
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
