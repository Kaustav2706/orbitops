import { WorkspaceRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { uploadSingleDocument } from '../../middleware/upload.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  createInvoiceHandler,
  deleteInvoiceHandler,
  evaluateInvoiceHandler,
  extractInvoiceHandler,
  getInvoiceDocumentHandler,
  getInvoiceEvaluationHandler,
  getInvoiceHandler,
  getInvoiceHistoryHandler,
  listInvoiceExtractionsHandler,
  listInvoicesHandler,
  submitInvoiceHandler,
  updateInvoiceHandler,
  uploadInvoiceDocumentHandler,
} from './invoices.controller.js';
import {
  createInvoiceSchema,
  extractInvoiceSchema,
  invoiceIdParamSchema,
  listInvoicesQuerySchema,
  updateInvoiceSchema,
} from './invoices.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireWorkspace(),
  validateRequest({ query: listInvoicesQuerySchema }),
  asyncHandler(listInvoicesHandler),
);

router.post(
  '/',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ body: createInvoiceSchema }),
  asyncHandler(createInvoiceHandler),
);

router.get(
  '/:id',
  requireWorkspace(),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(getInvoiceHandler),
);

router.patch(
  '/:id',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ params: invoiceIdParamSchema, body: updateInvoiceSchema }),
  asyncHandler(updateInvoiceHandler),
);

router.delete(
  '/:id',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(deleteInvoiceHandler),
);

router.post(
  '/:id/upload',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ params: invoiceIdParamSchema }),
  uploadSingleDocument,
  asyncHandler(uploadInvoiceDocumentHandler),
);

router.get(
  '/:id/document',
  requireWorkspace(),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(getInvoiceDocumentHandler),
);

router.post(
  '/:id/extract',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ params: invoiceIdParamSchema, body: extractInvoiceSchema }),
  asyncHandler(extractInvoiceHandler),
);

router.get(
  '/:id/extractions',
  requireWorkspace(),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(listInvoiceExtractionsHandler),
);

router.post(
  '/:id/evaluate',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER, WorkspaceRole.APPROVER]),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(evaluateInvoiceHandler),
);

router.get(
  '/:id/evaluation',
  requireWorkspace(),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(getInvoiceEvaluationHandler),
);

router.post(
  '/:id/submit',
  requireWorkspace([WorkspaceRole.ADMIN, WorkspaceRole.REQUESTER]),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(submitInvoiceHandler),
);

router.get(
  '/:id/history',
  requireWorkspace(),
  validateRequest({ params: invoiceIdParamSchema }),
  asyncHandler(getInvoiceHistoryHandler),
);

export const invoicesRouter = router;
