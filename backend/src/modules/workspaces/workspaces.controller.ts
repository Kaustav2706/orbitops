import type { Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type {
  AddMemberInput,
  CreateWorkspaceInput,
  UpdateMemberRoleInput,
} from './workspaces.schemas.js';
import {
  addWorkspaceMember,
  createWorkspace,
  getWorkspaceDetails,
  listUserWorkspaces,
  listWorkspaceMembers,
  removeWorkspaceMember,
  updateWorkspaceMemberRole,
} from './workspaces.service.js';

export async function listWorkspacesHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  const workspaces = await listUserWorkspaces(req.user.id);
  sendSuccess(res, workspaces, 200);
}

export async function createWorkspaceHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  const input = req.body as CreateWorkspaceInput;
  const workspace = await createWorkspace(req.user.id, input);
  sendSuccess(res, workspace, 201);
}

export async function getWorkspaceHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const details = await getWorkspaceDetails(req.workspace.id, req.workspace.role);
  sendSuccess(res, details, 200);
}

export async function listMembersHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const members = await listWorkspaceMembers(req.workspace.id);
  sendSuccess(res, members, 200);
}

export async function addMemberHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const input = req.body as AddMemberInput;
  const member = await addWorkspaceMember(req.workspace.id, input);
  sendSuccess(res, member, 201);
}

export async function updateMemberRoleHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const memberId = req.params['memberId'] ?? '';
  const input = req.body as UpdateMemberRoleInput;
  const updated = await updateWorkspaceMemberRole(req.workspace.id, memberId, input);
  sendSuccess(res, updated, 200);
}

export async function removeMemberHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const memberId = req.params['memberId'] ?? '';
  await removeWorkspaceMember(req.workspace.id, memberId);
  sendSuccess(res, { removed: true }, 200);
}
