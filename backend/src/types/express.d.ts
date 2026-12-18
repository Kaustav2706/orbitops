import type { WorkspaceRole } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export interface ActiveWorkspaceContext {
  id: string;
  name: string;
  role: WorkspaceRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      workspace?: ActiveWorkspaceContext;
    }
  }
}

export {};
