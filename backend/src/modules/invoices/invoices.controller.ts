import type { Request, Response } from 'express';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { submitInvoiceForApproval } from '../approvals/approvals.service.js';
import {
  evaluateInvoiceByPolicy,
  getLatestInvoiceEvaluation,
} from '../policies/policies.service.js';
import { extractInvoiceDocument, listInvoiceExtractions } from './invoice-extraction.service.js';
import { getInvoiceTraceabilityHistory } from './invoice-history.service.js';
import type {
  CreateInvoiceInput,
  ExtractInvoiceInput,
  ListInvoicesQuery,
  UpdateInvoiceInput,
} from './invoices.schemas.js';
import {
  createInvoice,
  deleteInvoice,
  getInvoiceById,
  getInvoiceDocument,
  listInvoices,
  updateInvoice,
  uploadInvoiceDocument,
} from './invoices.service.js';

export async function listInvoicesHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const query = req.query as unknown as ListInvoicesQuery;
  const invoices = await listInvoices(req.workspace.id, query);
  sendSuccess(res, invoices, 200);
}

export async function createInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const input = req.body as CreateInvoiceInput;
  const invoice = await createInvoice(req.workspace.id, req.user.id, input);
  sendSuccess(res, invoice, 201);
}

export async function getInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const invoice = await getInvoiceById(req.workspace.id, invoiceId);
  sendSuccess(res, invoice, 200);
}

export async function updateInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const input = req.body as UpdateInvoiceInput;
  const invoice = await updateInvoice(req.workspace.id, invoiceId, input);
  sendSuccess(res, invoice, 200);
}

export async function deleteInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  await deleteInvoice(req.workspace.id, invoiceId, req.user.id, req.workspace.role);
  sendSuccess(res, { deleted: true }, 200);
}

export async function uploadInvoiceDocumentHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const invoice = await uploadInvoiceDocument(
    req.workspace.id,
    invoiceId,
    req.file,
    req.user?.id ?? null,
  );
  sendSuccess(res, invoice, 200);
}

export async function getInvoiceDocumentHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const doc = await getInvoiceDocument(req.workspace.id, invoiceId);

  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${doc.originalName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(doc.buffer);
}

export async function extractInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const body = (req.body ?? {}) as ExtractInvoiceInput;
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
  const requestId =
    typeof req.id === 'string' || typeof req.id === 'number' ? String(req.id) : undefined;

  const result = await extractInvoiceDocument(req.workspace.id, invoiceId, {
    idempotencyKey,
    force: body.force,
    requestId,
    actorId: req.user?.id ?? null,
  });

  sendSuccess(res, result, 200);
}

export async function listInvoiceExtractionsHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const extractions = await listInvoiceExtractions(req.workspace.id, invoiceId);
  sendSuccess(res, extractions, 200);
}

export async function evaluateInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const evaluation = await evaluateInvoiceByPolicy(req.workspace.id, invoiceId, req.user.id);
  sendSuccess(res, evaluation, 200);
}

export async function getInvoiceEvaluationHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const evaluation = await getLatestInvoiceEvaluation(req.workspace.id, invoiceId);
  sendSuccess(res, evaluation, 200);
}

export async function submitInvoiceHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const approvalRequest = await submitInvoiceForApproval(req.workspace.id, invoiceId, req.user.id);
  sendSuccess(res, approvalRequest, 201);
}

export async function getInvoiceHistoryHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const invoiceId = req.params['id'] ?? '';
  const history = await getInvoiceTraceabilityHistory(req.workspace.id, invoiceId);
  sendSuccess(res, history, 200);
}
