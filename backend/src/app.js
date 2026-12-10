import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { pingDatabase } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { ipLimiter } from './middleware/rateLimiters.js';
import { requestContext } from './middleware/requestContext.js';
import approvalsRoutes from './modules/approvals/approvals.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import claimsRoutes from './modules/claims/claims.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestContext);
  app.use(ipLimiter);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', async (req, res) => {
    try {
      const latencyMs = Math.round((await pingDatabase()) * 100) / 100;
      res.json({ data: { status: 'ok', uptimeSeconds: Math.round(process.uptime()), database: { connected: true, driver: 'mysql2', latencyMs } } });
    } catch {
      res.status(503).json({ error: { code: 'DATABASE_DOWN', message: 'Database is unreachable.', requestId: req.id } });
    }
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/claims', claimsRoutes);
  app.use('/api/v1/approvals', approvalsRoutes);
  app.use('/api/v1/reports', reportsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
