import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../utils/appError.js';

function limiter({ limit, key }) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: key,
    handler: (req, res, next, options) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Slow down and retry.', {
        retryAfterSeconds: Math.ceil(options.windowMs / 1000),
      })),
  });
}

const byUser = (req) => `user:${req.user.id}`;

export const ipLimiter = limiter({
  limit: env.RATE_LIMIT_IP_PER_MIN,
  key: (req) => ipKeyGenerator(req.ip),
});

export const loginLimiter = limiter({
  limit: env.RATE_LIMIT_LOGIN_PER_MIN,
  key: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '').toLowerCase().slice(0, 190)}`,
});

export const claimWriteLimiter = limiter({ limit: env.RATE_LIMIT_WRITE_PER_MIN, key: byUser });
export const decisionLimiter = limiter({ limit: env.RATE_LIMIT_DECISION_PER_MIN, key: byUser });
export const exportLimiter = limiter({ limit: env.RATE_LIMIT_EXPORT_PER_MIN, key: byUser });
