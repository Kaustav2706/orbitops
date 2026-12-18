import { WorkspaceRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  approveRequestHandler,
  getApprovalByIdHandler,
  listApprovalHistoryHandler,
  listPendingApprovalsHandler,
  rejectRequestHandler,
} from './approvals.controller.js';
import {
  approvalIdParamSchema,
  approveRequestSchema,
  listApprovalsQuerySchema,
  rejectRequestSchema,
} from './approvals.schemas.js';

const router = Router();

router.use(requireAuth);

router.get('/pending', requireWorkspace(), asyncHandler(listPendingApprovalsHandler));

router.get(
  '/history',
  requireWorkspace(),
  validateRequest({ query: listApprovalsQuerySchema }),
  asyncHandler(listApprovalHistoryHandler),
);

router.get(
  '/:id',
  requireWorkspace(),
  validateRequest({ params: approvalIdParamSchema }),
  asyncHandler(getApprovalByIdHandler),
);

router.post(
  '/:id/approve',
  // Workspace membership verified here; role authorization + audit event handled in service.
  requireWorkspace(),
  validateRequest({ params: approvalIdParamSchema, body: approveRequestSchema }),
  asyncHandler(approveRequestHandler),
);

router.post(
  '/:id/reject',
  requireWorkspace(),
  validateRequest({ params: approvalIdParamSchema, body: rejectRequestSchema }),
  asyncHandler(rejectRequestHandler),
);

// Keep WorkspaceRole imported cleanly if needed later; avoid unused import error.
export const APPROVAL_ROLES_INFO = [WorkspaceRole.ADMIN, WorkspaceRole.APPROVER] as const;
export const approvalsRouter = router;
