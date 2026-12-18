import type { Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type {
  ApproveRequestInput,
  ListApprovalsQuery,
  RejectRequestInput,
} from './approvals.schemas.js';
import {
  approveApprovalRequest,
  getApprovalById,
  listApprovalHistory,
  listPendingApprovals,
  rejectApprovalRequest,
} from './approvals.service.js';

export async function listPendingApprovalsHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const items = await listPendingApprovals(req.workspace.id);
  sendSuccess(res, items, 200);
}

export async function listApprovalHistoryHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const query = req.query as unknown as ListApprovalsQuery;
  const items = await listApprovalHistory(req.workspace.id, query);
  sendSuccess(res, items, 200);
}

export async function getApprovalByIdHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const approvalId = req.params['id'] ?? '';
  const item = await getApprovalById(req.workspace.id, approvalId);
  sendSuccess(res, item, 200);
}

export async function approveRequestHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const approvalId = req.params['id'] ?? '';
  const input = (req.body ?? {}) as ApproveRequestInput;
  const updated = await approveApprovalRequest(
    req.workspace.id,
    approvalId,
    req.user.id,
    req.workspace.role,
    input,
  );
  sendSuccess(res, updated, 200);
}

export async function rejectRequestHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const approvalId = req.params['id'] ?? '';
  const input = req.body as RejectRequestInput;
  const updated = await rejectApprovalRequest(
    req.workspace.id,
    approvalId,
    req.user.id,
    req.workspace.role,
    input,
  );
  sendSuccess(res, updated, 200);
}
