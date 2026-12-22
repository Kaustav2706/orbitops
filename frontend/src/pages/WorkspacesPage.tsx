import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Building2, LogOut, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { BrandMark } from '../components/BrandMark';
import { CardSkeleton, EmptyState, ErrorBanner } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateShort } from '../lib/format';
import { ROLE_META } from '../lib/status';

export function WorkspacesPage() {
  const { user, activeWorkspace, selectWorkspace, refreshSession, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [wsName, setWsName] = useState('');
  const [createError, setCreateError] = useState<unknown>(null);

  const workspacesQuery = useQuery({
    queryKey: ['workspaces', user?.id],
    queryFn: () => api.workspaces.list(),
    enabled: Boolean(user),
  });

  const createMutation = useMutation({
    mutationFn: (name: string) => api.workspaces.create({ name }),
    onSuccess: async (created) => {
      setCreateOpen(false);
      setWsName('');
      setCreateError(null);
      await queryClient.invalidateQueries({ queryKey: ['workspaces', user?.id] });
      const refreshed = await refreshSession();
      selectWorkspace(created.id, refreshed);
      navigate('/');
    },
    onError: (err) => setCreateError(err),
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (wsName.trim().length < 2) {
      setCreateError(new Error('Workspace name must be at least 2 characters.'));
      return;
    }
    createMutation.mutate(wsName.trim());
  };

  return (
    <div className="min-h-screen bg-canvas px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <BrandMark className="h-7 w-7" />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-ink">Select Workspace</h1>
              <p className="text-[13px] text-ink-muted">
                Signed in as <span className="text-ink">{user?.name}</span>{' '}
                <span className="font-mono text-xs text-ink-dim">({user?.email})</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              New Workspace
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="btn-secondary"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              Sign out
            </button>
          </div>
        </div>

        {workspacesQuery.isError && (
          <ErrorBanner
            error={workspacesQuery.error}
            onRetry={() => void workspacesQuery.refetch()}
            className="mb-4"
          />
        )}

        {workspacesQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <CardSkeleton height="h-28" />
            <CardSkeleton height="h-28" />
          </div>
        ) : (workspacesQuery.data ?? []).length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-5 w-5" strokeWidth={1.5} />}
            title="No workspaces found"
            description="Create a workspace to configure spending policies, onboard vendors, and process invoices on Stellar Testnet."
            action={
              <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Create Workspace
              </button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {(workspacesQuery.data ?? []).map((ws) => {
              const roleMeta = ROLE_META[ws.role];
              const isSelected = activeWorkspace?.id === ws.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => {
                    selectWorkspace(ws.id);
                    navigate('/');
                  }}
                  className={`card group flex flex-col justify-between p-5 text-left transition-colors duration-fast hover:border-border-strong hover:bg-surface-hover ${
                    isSelected ? 'border-terracotta/50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-border bg-canvas text-ink-muted">
                        <Building2 className="h-4 w-4" strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[14.5px] font-semibold text-ink">
                          {ws.name}
                        </div>
                        <div className="font-mono text-[11px] text-ink-dim">
                          Joined {formatDateShort(ws.joinedAt)}
                        </div>
                      </div>
                    </div>
                    <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-border-subtle pt-3 text-[12px] text-ink-muted">
                    <span className="font-mono text-[10.5px] text-ink-dim">
                      ID: {ws.id.slice(0, 8)}…
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-ink group-hover:text-terracotta transition-colors duration-fast">
                      Open
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        title="Create Workspace"
        subtitle="You will be assigned the ADMIN role and can configure policies and invite teammates."
        onClose={() => {
          setCreateOpen(false);
          setCreateError(null);
        }}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {createError !== null && <ErrorBanner error={createError} />}
          <div>
            <label htmlFor="new-ws-name" className="label-xs mb-1.5 block">
              Workspace Name
            </label>
            <input
              id="new-ws-name"
              type="text"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="e.g., Deccan Treasury Operations"
              className="input-base"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Creating…' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
