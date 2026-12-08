/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

// Postgres BIGINT columns (e.g. certificate_templates.max_source_size_bytes,
// storage_objects.size_bytes) map to JS BigInt via Prisma, which JSON.stringify cannot
// serialize natively and throws on. Values in this codebase are all well within
// Number.MAX_SAFE_INTEGER (byte sizes capped at 2 MiB), so converting to Number
// is safe and keeps API responses as plain JSON numbers rather than strings.
// eslint-disable-next-line no-extend-native
BigInt.prototype.toJSON = function toJSON() {
  return Number(this);
};

const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const adminRouter = require('./routes/admin');
const catalogRouter = require('./routes/catalog');
const institutionRouter = require('./routes/institution');
const recruiterRouter = require('./routes/recruiter');
const verificationRouter = require('./routes/verification');
const presentationKeysRouter = require('./routes/presentationKeys');
const studentRouter = require('./routes/student');
const credentialsRouter = require('./routes/credentials');
const requestId = require('./middleware/requestId');
const errorHandler = require('./middleware/errorHandler');
const AppError = require('./utils/AppError');

// environment-configured CORS allowlist, no wildcard authenticated CORS.
function corsOptions() {
  const origins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    origin(origin, callback) {
      if (!origin || origins.includes(origin)) {
        callback(null, true);
        return;
      }
      // AppError here (not a plain Error) so this expected rejection gets the right
      // status code instead of falling through to a misleading 500 in errorHandler.js.
      callback(new AppError('FORBIDDEN', 'This origin is not allowed to access this API.', 403));
    },
    credentials: true,
  };
}

function createApp() {
  const app = express();

  // Trusts exactly one reverse-proxy hop's X-Forwarded-For so req.ip and rate limiting
  // (loginRateLimit.js/verificationRateLimit.js) see the real client IP. Trusting every
  // hop would let a caller spoof the header directly to bypass IP-keyed rate limiting.
  app.set('trust proxy', 1);

  app.use(requestId);
  // security headers (CSP, X-Content-Type-Options, X-Frame-Options,
  // HSTS, etc.) on every route. crossOriginResourcePolicy relaxed to cross-origin since
  // this is a pure JSON API consumed by a separate frontend origin (no same-origin HTML
  // assets served here that would need the stricter default).
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors(corsOptions()));
  app.use(express.json({ limit: '1mb' })); // request body size limit
  // express.json's raw body-parser errors (bad JSON, body over the 1MB limit) are client
  // errors, not server errors, so map them to AppError here instead of letting them fall
  // through to errorHandler.js as unrecognized types and return a misleading 500.
  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      next(new AppError('VALIDATION_ERROR', 'Request body is not valid JSON.', 400));
      return;
    }
    if (err.type === 'entity.too.large') {
      next(new AppError('VALIDATION_ERROR', 'Request body exceeds the 1MB size limit.', 413));
      return;
    }
    next(err);
  });
  app.use(cookieParser());

  app.use('/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/catalog', catalogRouter);
  app.use('/api/v1/institution', institutionRouter);
  app.use('/api/v1/recruiter', recruiterRouter);
  app.use('/api/v1/verification', verificationRouter);
  app.use('/api/v1/presentation-keys', presentationKeysRouter);
  app.use('/api/v1/student', studentRouter);
  app.use('/api/v1/partner', credentialsRouter);

  app.use((req, res, next) => {
    next(new AppError('RESOURCE_NOT_FOUND', 'Not found.', 404));
  });

  app.use(errorHandler);

  return app;
}

module.exports = createApp;
