import { ZodError } from 'zod';
import { AppError } from '../utils/appError.js';
import { logger, serializeError } from '../utils/logger.js';

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}.`));
}

function translate(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', details);
  }
  if (err?.type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  if (err?.type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  if (err?.code === 'ER_DUP_ENTRY') return new AppError(409, 'DUPLICATE_RESOURCE', 'That record already exists.');
  if (err?.code === 'ER_LOCK_DEADLOCK' || err?.code === 'ER_LOCK_WAIT_TIMEOUT') {
    return new AppError(503, 'TRY_AGAIN', 'The database was busy. Retry the request.');
  }
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.');
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const mapped = translate(err);
  const context = { requestId: req.id, method: req.method, path: req.path, code: mapped.code, userId: req.user?.id ?? null };
  if (mapped.status >= 500) logger.error('request_failed', { ...context, err: serializeError(err) });
  else logger.warn('request_rejected', { ...context, status: mapped.status });
  return res.status(mapped.status).json({
    error: { code: mapped.code, message: mapped.message, details: mapped.details, requestId: req.id },
  });
}
