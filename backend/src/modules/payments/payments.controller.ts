import type { Request, Response } from 'express';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type {
  ListPaymentsQuery,
  PreparePaymentInput,
  SubmitPaymentInput,
} from './payments.schemas.js';
import {
  getPaymentById,
  listPayments,
  prepareInvoicePayment,
  submitPreparedPayment,
  verifyPaymentSettlement,
} from './payments.service.js';

export async function listPaymentsHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const query = req.query as unknown as ListPaymentsQuery;
  const items = await listPayments(req.workspace.id, query);
  sendSuccess(res, items, 200);
}

export async function getPaymentHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const paymentId = req.params['id'] ?? '';
  const item = await getPaymentById(req.workspace.id, paymentId);
  sendSuccess(res, item, 200);
}

export async function preparePaymentHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['invoiceId'] ?? '';
  const body = req.body as PreparePaymentInput;
  const headerKey = req.headers['idempotency-key'];
  const normalizedHeaderKey =
    typeof headerKey === 'string' && headerKey.trim().length > 0 ? headerKey.trim() : undefined;

  if (body.idempotencyKey && normalizedHeaderKey && body.idempotencyKey !== normalizedHeaderKey) {
    throw new BadRequestError(
      'Body idempotencyKey does not match Idempotency-Key header',
      'IDEMPOTENCY_KEY_MISMATCH',
    );
  }

  const idempotencyKey = body.idempotencyKey ?? normalizedHeaderKey;

  const result = await prepareInvoicePayment(
    req.workspace.id,
    invoiceId,
    req.user.id,
    req.workspace.role,
    {
      sourceWallet: body.sourceWallet,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    },
  );

  sendSuccess(res, result, result.idempotentReplay ? 200 : 201);
}

export async function submitPaymentHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const paymentId = req.params['paymentId'] ?? '';
  const body = req.body as SubmitPaymentInput;
  const payment = await submitPreparedPayment(
    req.workspace.id,
    paymentId,
    req.user.id,
    req.workspace.role,
    body,
  );
  const statusCode = payment.status === 'RECONCILIATION_REQUIRED' ? 202 : 200;
  sendSuccess(res, payment, statusCode);
}

export async function verifyPaymentHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const paymentId = req.params['id'] ?? '';
  const result = await verifyPaymentSettlement(req.workspace.id, paymentId, req.user?.id ?? null);
  sendSuccess(res, result, 200);
}
