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

// SIGTERM (container stop/restart, e.g. `docker stop`, orchestrator rolling deploy) and
// SIGINT (Ctrl+C in local dev) otherwise hit Node's default disposition — immediate
// termination, with no chance to drain in-flight HTTP requests or let the job
// processor's current poll cycle finish (see jobProcessor.js's stopProcessorLoop for why
// that matters even though each job's own lease/transaction is independently safe). Only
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

  // server.close()'s callback only fires once every open socket closes — Node does not
  // force-close idle keep-alive connections on its own, so a single client sitting on an
  // idle keep-alive socket (a load balancer, an orchestrator's own HTTP healthcheck) can
  // otherwise stall the callback past the container runtime's SIGKILL grace period,
  // discovered only by actually running this in Docker and sending SIGTERM with a
  // healthcheck-warmed connection present (docker stop hit SIGKILL, exit 137, this
  // handler's own log line printed but process.exit(0) never ran). closeIdleConnections()
  // (Node >=18.2) drops idle sockets immediately while still letting any in-flight
  // request finish before its connection counts as closable. Stopping the job processor
  // is run concurrently with the HTTP drain, not nested inside its callback, so a slow
  // HTTP drain can never block draining the job processor (or vice versa).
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
