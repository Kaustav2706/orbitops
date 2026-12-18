import { WorkspaceRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { getWorkspacePolicyHandler, updateWorkspacePolicyHandler } from './policies.controller.js';
import { updateWorkspacePolicySchema } from './policies.schemas.js';

const router = Router();

router.use(requireAuth);

router.get('/', requireWorkspace(), asyncHandler(getWorkspacePolicyHandler));

router.put(
  '/',
  requireWorkspace([WorkspaceRole.ADMIN]),
  validateRequest({ body: updateWorkspacePolicySchema }),
  asyncHandler(updateWorkspacePolicyHandler),
);

router.patch(
  '/',
  requireWorkspace([WorkspaceRole.ADMIN]),
  validateRequest({ body: updateWorkspacePolicySchema }),
  asyncHandler(updateWorkspacePolicyHandler),
);

export const policiesRouter = router;
