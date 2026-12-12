import { randomUUID } from 'node:crypto';
import { logger } from '../utils/logger.js';

export function requestContext(req, res, next) {
  req.id = req.get('x-request-id')?.slice(0, 64) || randomUUID();
  res.setHeader('X-Request-Id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    logger.info('http_request', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100,
      userId: req.user?.id ?? null,
    });
  });
  next();
}
