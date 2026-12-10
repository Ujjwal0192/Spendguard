import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { exportLimiter } from '../../middleware/rateLimiters.js';
import { validate } from '../../middleware/validate.js';
import { CATEGORIES, STATUSES } from '../claims/claims.schema.js';
import * as service from './reports.service.js';

const exportQuery = z.object({
  status: z.enum(STATUSES).optional(),
  category: z.enum(CATEGORIES).optional(),
}).strict();

const router = Router();
router.use(authenticate, requireRole('MANAGER', 'FINANCE'));

router.get('/summary', async (req, res) => {
  res.json({ data: await service.spendSummary(req.user) });
});

router.get('/export.csv', exportLimiter, validate({ query: exportQuery }), async (req, res) => {
  const { csv, rowCount } = await service.claimsCsv(req.user, req.valid.query);
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="claims.csv"',
    'X-Row-Count': String(rowCount),
  });
  res.send(csv);
});

export default router;
