import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { claimWriteLimiter } from '../../middleware/rateLimiters.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './claims.controller.js';
import { createClaimBody, idParam, listClaimsQuery } from './claims.schema.js';

const router = Router();
router.use(authenticate);
router.get('/policy-rules', controller.rules);
router.get('/', validate({ query: listClaimsQuery }), controller.list);
router.post('/', claimWriteLimiter, validate({ body: createClaimBody }), controller.create);
router.get('/:id', validate({ params: idParam }), controller.detail);
router.patch('/:id/submit', claimWriteLimiter, validate({ params: idParam }), controller.submit);
export default router;
