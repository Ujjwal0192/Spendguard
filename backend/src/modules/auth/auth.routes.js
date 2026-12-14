import { Router } from 'express';
import { authenticate, requireCsrfHeader } from '../../middleware/authenticate.js';
import { loginLimiter } from '../../middleware/rateLimiters.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import { loginBody } from './auth.schema.js';

const router = Router();
router.post('/login', loginLimiter, validate({ body: loginBody }), controller.login);
router.post('/refresh', requireCsrfHeader, controller.refresh);
router.post('/logout', requireCsrfHeader, controller.logout);
router.get('/me', authenticate, controller.me);
export default router;
