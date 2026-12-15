import { createApp } from './app.js';
import { pool } from './config/db.js';
import { env } from './config/env.js';
import { logger, serializeError } from './utils/logger.js';

const server = createApp().listen(env.PORT, () => {
  logger.info('server_started', { port: env.PORT, nodeEnv: env.NODE_ENV });
});

function shutdown(signal) {
  logger.info('shutdown_started', { signal });
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('unhandled_rejection', { err: serializeError(reason) });
  process.exit(1);
});
process.on('uncaughtException', (err) => {
  logger.error('uncaught_exception', { err: serializeError(err) });
  process.exit(1);
});
