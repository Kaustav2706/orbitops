import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus, Wallet } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '../components/Badge';
import { CopyButton } from '../components/CopyButton';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateShort } from '../lib/format';
import {
  connectFreighterWallet,
  detectFreighterWallet,
  type FreighterWalletState,
} from '../lib/freighter';
import { canManageWorkspace, ROLE_META } from '../lib/status';
import type { WorkspaceRole } from '../types/api';

const ROLES: WorkspaceRole[] = ['ADMIN', 'APPROVER', 'REQUESTER', 'VIEWER'];

export function SettingsPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id ?? '';
  const isAdmin = canManageWorkspace(activeWorkspace?.role ?? null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('REQUESTER');
  const [actionError, setActionError] = useState<unknown>(null);
  const [inviteError, setInviteError] = useState<unknown>(null);

  const [wallet, setWallet] = useState<FreighterWalletState | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);

  useEffect(() => {
    void detectFreighterWallet().then(setWallet);
  }, []);

  const detailQuery = useQuery({
    queryKey: ['workspace-detail', wsId],
    queryFn: () => api.workspaces.detail(wsId),
    enabled: Boolean(wsId),
  });

  const membersQuery = useQuery({
    queryKey: ['workspace-members', wsId],
    queryFn: () => api.workspaces.members(wsId),
    enabled: Boolean(wsId),
  });

  const stellarConfigQuery = useQuery({
    queryKey: ['stellar-config'],
    queryFn: () => api.stellar.config(),
    staleTime: 5 * 60_000,
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      api.workspaces.addMember(wsId, { email: inviteEmail.trim(), role: inviteRole }),
    onSuccess: async () => {
      setInviteOpen(false);
      setInviteEmail('');
      setInviteError(null);
      await queryClient.invalidateQueries({ queryKey: ['workspace-members', wsId] });
      await queryClient.invalidateQueries({ queryKey: ['workspace-detail', wsId] });
    },
    onError: (err) => setInviteError(err),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: WorkspaceRole }) =>
      api.workspaces.updateMemberRole(wsId, memberId, role),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['workspace-members', wsId] });
    },
    onError: (err) => setActionError(err),
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) => api.workspaces.removeMember(wsId, memberId),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['workspace-members', wsId] });
      await queryClient.invalidateQueries({ queryKey: ['workspace-detail', wsId] });
    },
    onError: (err) => setActionError(err),
  });

  const handleInviteSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.includes('@')) {
      setInviteError(new Error('Enter a valid email address for an existing OrbitOps user.'));
      return;
    }
    setInviteError(null);
    addMemberMutation.mutate();
  };

  const handleConnectWallet = async () => {
    setWalletBusy(true);
    try {
      const next = await connectFreighterWallet(stellarConfigQuery.data?.networkPassphrase);
      setWallet(next);
    } finally {
      setWalletBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight text-ink">Settings</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Workspace members, Freighter wallet connection, and Stellar Testnet configuration.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setInviteError(null);
              setInviteOpen(true);
            }}
            className="btn-primary"
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={1.7} />
            Add Member
          </button>
        )}
      </div>

      {actionError !== null && <ErrorBanner error={actionError} />}

      {/* Workspace Summary + Stellar Network Config */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <div className="label-xs mb-3">Workspace Profile</div>
          {detailQuery.isError ? (
            <ErrorBanner error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
          ) : (
            <dl className="space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-2.5">
                <dt className="text-ink-muted">Name</dt>
                <dd className="font-medium text-ink">
                  {detailQuery.data?.name ?? activeWorkspace?.name ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-2.5">
                <dt className="text-ink-muted">Workspace ID</dt>
                <dd className="flex items-center gap-1.5 font-mono text-xs text-ink tabular">
                  {wsId}
                  <CopyButton value={wsId} label="Copy workspace ID" />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-2.5">
                <dt className="text-ink-muted">Your Role</dt>
                <dd>
                  {activeWorkspace && (
                    <Badge tone={ROLE_META[activeWorkspace.role].tone}>
                      {ROLE_META[activeWorkspace.role].label}
                    </Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Members</dt>
                <dd className="font-mono text-ink tabular">
                  {detailQuery.data?.memberCount ?? '—'}
                </dd>
              </div>
            </dl>
          )}
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="label-xs">Freighter Browser Wallet</div>
            {wallet?.connected && wallet.isTestnet ? (
              <Badge tone="sage" dot>
                Testnet Ready
              </Badge>
            ) : wallet?.connected && !wallet.isTestnet ? (
              <Badge tone="crimson" dot>
                Wrong Network
              </Badge>
            ) : (
              <Badge tone="neutral">Disconnected</Badge>
            )}
          </div>

          <p className="text-[12.5px] text-ink-muted mb-4">
            Transactions are signed locally inside Freighter. OrbitOps never requests or stores
            secret keys or recovery phrases.
          </p>

          {wallet?.address && (
            <div className="card-sunken mb-3 flex items-center justify-between gap-2 px-3 py-2">
              <span className="truncate font-mono text-xs text-ink">{wallet.address}</span>
              <CopyButton value={wallet.address} label="Copy wallet public key" />
            </div>
          )}

          {wallet?.error && (
            <div className="mb-3 rounded-control border border-[#D99B26]/30 bg-[#D99B26]/10 px-3 py-2 text-[12px] text-[#E8B44B]">
              {wallet.error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleConnectWallet()}
            disabled={walletBusy}
            className="btn-secondary w-full"
          >
            <Wallet className="h-4 w-4" strokeWidth={1.5} />
            {walletBusy
              ? 'Connecting Freighter…'
              : wallet?.connected
                ? 'Refresh Freighter Connection'
                : 'Connect Freighter Wallet'}
          </button>

          {stellarConfigQuery.data && (
            <div className="mt-4 space-y-1.5 border-t border-border-subtle pt-3 font-mono text-[11px] text-ink-muted">
              <div className="flex justify-between gap-2">
                <span>Network</span>
                <span className="text-ink">{stellarConfigQuery.data.networkPassphrase}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Asset</span>
                <span className="text-ink">{stellarConfigQuery.data.usdcAssetCode} (Testnet)</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Issuer</span>
                <span className="truncate text-ink">
                  {stellarConfigQuery.data.usdcIssuer.slice(0, 8)}…
                  {stellarConfigQuery.data.usdcIssuer.slice(-6)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Members Table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-[14px] font-semibold text-ink">Workspace Members</h2>
          {!isAdmin && (
            <span className="text-[12px] text-ink-dim">Only ADMIN can manage members</span>
          )}
        </div>

        {membersQuery.isError ? (
          <div className="p-4">
            <ErrorBanner error={membersQuery.error} onRetry={() => void membersQuery.refetch()} />
          </div>
        ) : membersQuery.isLoading ? (
          <TableSkeleton rows={3} cols={4} />
        ) : (membersQuery.data ?? []).length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No members listed"
              description="Workspace members returned from the backend API will appear here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken text-ink-muted">
                  <th className="label-xs px-5 py-2.5">Member</th>
                  <th className="label-xs px-4 py-2.5">Email</th>
                  <th className="label-xs px-4 py-2.5">Role</th>
                  <th className="label-xs px-4 py-2.5">Added</th>
                  {isAdmin && <th className="label-xs px-5 py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(membersQuery.data ?? []).map((m) => (
                  <tr key={m.id} className="hover:bg-surface-hover transition-colors duration-fast">
                    <td className="px-5 py-3 font-medium text-ink">{m.user.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-muted">{m.user.email}</td>
                    <td className="px-4 py-3">
                      {isAdmin ? (
                        <select
                          aria-label={`Role for ${m.user.name}`}
                          value={m.role}
                          onChange={(e) =>
                            updateRoleMutation.mutate({
                              memberId: m.id,
                              role: e.target.value as WorkspaceRole,
                            })
                          }
                          className="input-base py-1 px-2 text-xs w-auto font-mono"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone={ROLE_META[m.role].tone}>{ROLE_META[m.role].label}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-muted tabular">
                      {formatDateShort(m.createdAt)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeMutation.mutate(m.id)}
                          disabled={removeMutation.isPending}
                          className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs text-ink-muted hover:bg-[#D64545]/12 hover:text-[#EA7272] transition-colors duration-fast"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={inviteOpen}
        title="Add Workspace Member"
        subtitle="Add an existing registered OrbitOps user by email address."
        onClose={() => {
          setInviteOpen(false);
          setInviteError(null);
        }}
      >
        <form onSubmit={handleInviteSubmit} className="space-y-4">
          {inviteError !== null && <ErrorBanner error={inviteError} />}
          <div>
            <label htmlFor="member-email" className="label-xs mb-1.5 block">
              User Email
            </label>
            <input
              id="member-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="e.g., arjun.mehta@company.in"
              className="input-base"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="member-role" className="label-xs mb-1.5 block">
              Workspace Role
            </label>
            <select
              id="member-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
              className="input-base font-mono"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInviteOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={addMemberMutation.isPending} className="btn-primary">
              {addMemberMutation.isPending ? 'Adding…' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
