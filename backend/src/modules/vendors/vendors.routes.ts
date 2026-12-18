import { WorkspaceRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  createVendorHandler,
  deleteVendorHandler,
  getVendorHandler,
  listVendorsHandler,
  updateVendorHandler,
} from './vendors.controller.js';
import {
  createVendorSchema,
  listVendorsQuerySchema,
  updateVendorSchema,
  vendorIdParamSchema,
} from './vendors.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireWorkspace(),
  validateRequest({ query: listVendorsQuerySchema }),
  asyncHandler(listVendorsHandler),
);

router.post(
  '/',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ body: createVendorSchema }),
  asyncHandler(createVendorHandler),
);

router.get(
  '/:id',
  requireWorkspace(),
  validateRequest({ params: vendorIdParamSchema }),
  asyncHandler(getVendorHandler),
);

router.patch(
  '/:id',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ params: vendorIdParamSchema, body: updateVendorSchema }),
  asyncHandler(updateVendorHandler),
);

router.delete(
  '/:id',
  requireWorkspace([WorkspaceRole.ADMIN]),
  validateRequest({ params: vendorIdParamSchema }),
  asyncHandler(deleteVendorHandler),
);

export const vendorsRouter = router;
