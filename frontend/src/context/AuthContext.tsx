import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, setUnauthorizedHandler } from '../lib/api';
import {
  clearSessionStorage,
  getStoredToken,
  getStoredWorkspaceId,
  setStoredToken,
  setStoredWorkspaceId,
  setStoredWorkspaceRole,
} from '../lib/session';
import type {
  AuthSessionResponse,
  AuthWorkspaceSummary,
  PublicUser,
  WorkspaceRole,
} from '../types/api';

export interface ActiveWorkspace {
  id: string;
  name: string;
  role: WorkspaceRole;
}

interface AuthContextValue {
  user: PublicUser | null;
  workspaces: ActiveWorkspace[];
  activeWorkspace: ActiveWorkspace | null;
  token: string | null;
  isLoading: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<ActiveWorkspace[]>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    workspaceName?: string;
  }) => Promise<ActiveWorkspace[]>;
  logout: () => void;
  selectWorkspace: (workspaceId: string, overrideWorkspaces?: ActiveWorkspace[]) => void;
  refreshSession: () => Promise<ActiveWorkspace[]>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeAuthWorkspaces(list: AuthWorkspaceSummary[]): ActiveWorkspace[] {
  return list.map((w) => ({
    id: w.workspaceId,
    name: w.name ?? w.workspaceName ?? 'Unnamed Workspace',
    role: w.role,
  }));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<PublicUser | null>(null);
  const [workspaces, setWorkspaces] = useState<ActiveWorkspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(() =>
    getStoredWorkspaceId(),
  );
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [authError, setAuthError] = useState<string | null>(null);

  const applySessionWorkspaces = useCallback(
    (normalized: ActiveWorkspace[], preferExisting = true) => {
      setWorkspaces(normalized);
      const currentId = preferExisting ? getStoredWorkspaceId() : null;
      const matched = normalized.find((w) => w.id === currentId);
      if (matched) {
        setActiveWorkspaceId(matched.id);
        setStoredWorkspaceId(matched.id);
        setStoredWorkspaceRole(matched.role);
      } else if (normalized.length === 1 && normalized[0]) {
        setActiveWorkspaceId(normalized[0].id);
        setStoredWorkspaceId(normalized[0].id);
        setStoredWorkspaceRole(normalized[0].role);
      } else {
        setActiveWorkspaceId(null);
        setStoredWorkspaceId(null);
        setStoredWorkspaceRole(null);
      }
    },
    [],
  );

  const refreshSession = useCallback(async (): Promise<ActiveWorkspace[]> => {
    const existingToken = getStoredToken();
    if (!existingToken) {
      setUser(null);
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setIsLoading(false);
      return [];
    }

    setIsLoading(true);
    setAuthError(null);
    try {
      const me = await api.auth.me();
      setToken(existingToken);
      setUser(me.user);
      const normalized = normalizeAuthWorkspaces(me.workspaces);
      applySessionWorkspaces(normalized, true);
      return normalized;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSessionStorage();
        setToken(null);
        setUser(null);
        setWorkspaces([]);
        setActiveWorkspaceId(null);
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to verify session with backend API.',
        );
      }
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [applySessionWorkspaces]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const consumeAuthSession = useCallback(
    (session: AuthSessionResponse): ActiveWorkspace[] => {
      setStoredToken(session.accessToken);
      setToken(session.accessToken);
      setUser(session.user);
      setAuthError(null);
      const normalized = normalizeAuthWorkspaces(session.workspaces);
      setWorkspaces(normalized);
      if (normalized.length === 1 && normalized[0]) {
        setActiveWorkspaceId(normalized[0].id);
        setStoredWorkspaceId(normalized[0].id);
        setStoredWorkspaceRole(normalized[0].role);
      } else {
        setActiveWorkspaceId(null);
        setStoredWorkspaceId(null);
        setStoredWorkspaceRole(null);
      }
      queryClient.clear();
      return normalized;
    },
    [queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await api.auth.login({ email: email.trim(), password });
      return consumeAuthSession(session);
    },
    [consumeAuthSession],
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      workspaceName?: string;
    }) => {
      const session = await api.auth.register({
        name: payload.name.trim(),
        email: payload.email.trim(),
        password: payload.password,
        ...(payload.workspaceName?.trim()
          ? { workspaceName: payload.workspaceName.trim() }
          : {}),
      });
      return consumeAuthSession(session);
    },
    [consumeAuthSession],
  );

  const logout = useCallback(() => {
    clearSessionStorage();
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setAuthError(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionStorage();
      setToken(null);
      setUser(null);
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setAuthError('Your session expired. Please sign in again.');
      queryClient.clear();
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [queryClient]);

  const selectWorkspace = useCallback(
    (workspaceId: string, overrideWorkspaces?: ActiveWorkspace[]) => {
      const list = overrideWorkspaces ?? workspaces;
      const found = list.find((w) => w.id === workspaceId);
      if (!found) return;
      setActiveWorkspaceId(found.id);
      setStoredWorkspaceId(found.id);
      setStoredWorkspaceRole(found.role);
      queryClient.clear();
    },
    [queryClient, workspaces],
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      workspaces,
      activeWorkspace,
      token,
      isLoading,
      authError,
      login,
      register,
      logout,
      selectWorkspace,
      refreshSession,
    }),
    [
      user,
      workspaces,
      activeWorkspace,
      token,
      isLoading,
      authError,
      login,
      register,
      logout,
      selectWorkspace,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
