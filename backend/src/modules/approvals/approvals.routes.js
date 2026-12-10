import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { decisionLimiter } from '../../middleware/rateLimiters.js';
import { validate } from '../../middleware/validate.js';
import { idParam } from '../claims/claims.schema.js';
import * as controller from './approvals.controller.js';
import { decisionBody, queueQuery } from './approvals.schema.js';

const router = Router();
router.use(authenticate, requireRole('MANAGER', 'FINANCE'));
router.get('/queue', validate({ query: queueQuery }), controller.queue);
router.patch('/:id/decision', decisionLimiter, validate({ params: idParam, body: decisionBody }), controller.decide);
export default router;
