import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  downloadPaymentReceiptPdfHandler,
  getPaymentReceiptHandler,
} from '../receipts/receipts.controller.js';
import {
  getPaymentHandler,
  listPaymentsHandler,
  preparePaymentHandler,
  submitPaymentHandler,
  verifyPaymentHandler,
} from './payments.controller.js';
import {
  invoiceIdParamSchema,
  listPaymentsQuerySchema,
  paymentIdParamSchema,
  preparePaymentSchema,
  submitPaymentSchema,
  verifyPaymentIdParamSchema,
} from './payments.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireWorkspace(),
  validateRequest({ query: listPaymentsQuerySchema }),
  asyncHandler(listPaymentsHandler),
);

router.get(
  '/:id',
  requireWorkspace(),
  validateRequest({ params: verifyPaymentIdParamSchema }),
  asyncHandler(getPaymentHandler),
);

router.get(
  '/:id/verify',
  requireWorkspace(),
  validateRequest({ params: verifyPaymentIdParamSchema }),
  asyncHandler(verifyPaymentHandler),
);

router.get(
  '/:paymentId/receipt',
  requireWorkspace(),
  validateRequest({ params: paymentIdParamSchema }),
  asyncHandler(getPaymentReceiptHandler),
);

router.get(
  '/:paymentId/receipt/download',
  requireWorkspace(),
  validateRequest({ params: paymentIdParamSchema }),
  asyncHandler(downloadPaymentReceiptPdfHandler),
);

router.post(
  '/:invoiceId/prepare',
  requireWorkspace(),
  validateRequest({ params: invoiceIdParamSchema, body: preparePaymentSchema }),
  asyncHandler(preparePaymentHandler),
);

router.post(
  '/:paymentId/submit',
  requireWorkspace(),
  validateRequest({ params: paymentIdParamSchema, body: submitPaymentSchema }),
  asyncHandler(submitPaymentHandler),
);

export const paymentsRouter = router;
