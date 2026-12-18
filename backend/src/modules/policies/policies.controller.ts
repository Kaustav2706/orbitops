import type { Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type { UpdateWorkspacePolicyInput } from './policies.schemas.js';
import { getWorkspacePolicy, upsertWorkspacePolicy } from './policies.service.js';

export async function getWorkspacePolicyHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const policy = await getWorkspacePolicy(req.workspace.id);
  sendSuccess(res, policy, 200);
}

export async function updateWorkspacePolicyHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const input = req.body as UpdateWorkspacePolicyInput;
  const policy = await upsertWorkspacePolicy(
    req.workspace.id,
    req.user.id,
    req.workspace.role,
    input,
  );
  sendSuccess(res, policy, 200);
}
