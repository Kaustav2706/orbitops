import type { WorkspaceRole } from '@prisma/client';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { asyncHandler } from '../utils/async-handler.js';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../utils/errors.js';

const uuidSchema = z.string().uuid();

function resolveWorkspaceId(req: Request): string {
  const paramWorkspaceId = req.params['workspaceId'];
  const rawHeader = req.headers['x-workspace-id'];
  const headerWorkspaceId = typeof rawHeader === 'string' ? rawHeader.trim() : undefined;

  if (paramWorkspaceId && headerWorkspaceId && paramWorkspaceId !== headerWorkspaceId) {
    throw new BadRequestError(
      'Route workspaceId does not match x-workspace-id header',
      'WORKSPACE_ID_MISMATCH',
    );
  }

  const resolved = paramWorkspaceId ?? headerWorkspaceId;
  if (!resolved) {
    throw new BadRequestError('Workspace ID is required', 'WORKSPACE_ID_REQUIRED');
  }

  const parsed = uuidSchema.safeParse(resolved);
  if (!parsed.success) {
    throw new BadRequestError('Workspace ID must be a valid UUID', 'INVALID_WORKSPACE_ID');
  }

  return parsed.data;
}

export function requireWorkspace(allowedRoles?: readonly WorkspaceRole[]): RequestHandler {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
    }

    const workspaceId = resolveWorkspaceId(req);

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: req.user.id,
        },
      },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!membership) {
      throw new ForbiddenError(
        'You do not have access to this workspace',
        'WORKSPACE_ACCESS_DENIED',
      );
    }

    if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(membership.role)) {
      throw new ForbiddenError(
        `Role '${membership.role}' is not permitted for this operation`,
        'INSUFFICIENT_ROLE',
      );
    }

    req.workspace = {
      id: membership.workspace.id,
      name: membership.workspace.name,
      role: membership.role,
    };

    next();
  });
}

export function requireRoles(...allowedRoles: WorkspaceRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.workspace) {
      next(new ForbiddenError('Workspace context is required', 'WORKSPACE_ACCESS_DENIED'));
      return;
    }

    if (!allowedRoles.includes(req.workspace.role)) {
      next(
        new ForbiddenError(
          `Role '${req.workspace.role}' is not permitted for this operation`,
          'INSUFFICIENT_ROLE',
        ),
      );
      return;
    }

    next();
  };
}
