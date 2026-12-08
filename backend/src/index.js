/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Local dev convenience only: .env lives at the repo root (one level above backend/),
// not next to this file. In Docker/production the platform injects real env vars
// directly and no .env file exists in the image, so this call safely no-ops.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });

const { startProcessor, stopProcessor } = require('./processor');
const createApp = require('./app');

startProcessor();

const app = createApp();
const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`BlockCred API listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
});

// SIGTERM (container stop/restart) and SIGINT (Ctrl+C) otherwise hit Node's default
// immediate termination, with no chance to drain in-flight HTTP requests or let the job
// processor's current poll cycle finish (see jobProcessor.js's stopProcessorLoop). Only
// one shutdown should ever run even if both signals arrive.
let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out, forcing exit.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  // server.close()'s callback only fires once every open socket closes, and Node won't
  // force-close idle keep-alive connections on its own: a load balancer or healthcheck
  // sitting on one can stall this past the container's SIGKILL grace period.
  // closeIdleConnections() (Node >=18.2) drops idle sockets immediately while still
  // letting in-flight requests finish. Stopping the job processor runs concurrently
  // with the HTTP drain, not nested inside it, so neither can block the other.
  server.closeIdleConnections();
  const httpClosed = new Promise((resolve) => {
    server.close((err) => {
      if (err) console.error('Error while closing HTTP server:', err);
      resolve();
    });
  });

  Promise.all([httpClosed, stopProcessor().catch((procErr) => console.error('Error while stopping job processor:', procErr))]).finally(() => {
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
