import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  checkStellarAccountsHandler,
  getStellarPublicConfigHandler,
} from './stellar.controller.js';
import { checkStellarAccountSchema } from './stellar.schemas.js';

const router = Router();

router.use(requireAuth);

router.get('/config', getStellarPublicConfigHandler);

router.post(
  '/accounts/check',
  requireWorkspace(),
  validateRequest({ body: checkStellarAccountSchema }),
  asyncHandler(checkStellarAccountsHandler),
);

export const stellarRouter = router;
