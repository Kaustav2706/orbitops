import { WorkspaceRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { listAuditEventsHandler } from './audit.controller.js';
import { listAuditEventsQuerySchema } from './audit.schemas.js';

const router = Router();

router.use(requireAuth);

// Append-only at API level: read-only access restricted to ADMIN and APPROVER roles.
router.get(
  '/',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.APPROVER]),
  validateRequest({ query: listAuditEventsQuerySchema }),
  asyncHandler(listAuditEventsHandler),
);

export const auditRouter = router;
