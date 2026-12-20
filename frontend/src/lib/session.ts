import type { WorkspaceRole } from '../types/api';

const TOKEN_KEY = 'orbitops.accessToken';
const WORKSPACE_KEY = 'orbitops.workspaceId';
const WORKSPACE_ROLE_KEY = 'orbitops.workspaceRole';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors (private browsing)
  }
}

export function getStoredWorkspaceId(): string | null {
  try {
    return window.localStorage.getItem(WORKSPACE_KEY);
  } catch {
    return null;
  }
}

export function setStoredWorkspaceId(workspaceId: string | null): void {
  try {
    if (workspaceId) {
      window.localStorage.setItem(WORKSPACE_KEY, workspaceId);
    } else {
      window.localStorage.removeItem(WORKSPACE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredWorkspaceRole(): WorkspaceRole | null {
  try {
    const val = window.localStorage.getItem(WORKSPACE_ROLE_KEY);
    if (val === 'ADMIN' || val === 'REQUESTER' || val === 'APPROVER' || val === 'VIEWER') {
      return val;
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredWorkspaceRole(role: WorkspaceRole | null): void {
  try {
    if (role) {
      window.localStorage.setItem(WORKSPACE_ROLE_KEY, role);
    } else {
      window.localStorage.removeItem(WORKSPACE_ROLE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearSessionStorage(): void {
  setStoredToken(null);
  setStoredWorkspaceId(null);
  setStoredWorkspaceRole(null);
}
