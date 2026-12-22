import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Search, ShieldOff, Store, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../components/Badge';
import { CopyButton } from '../components/CopyButton';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateShort, isStellarPublicKey, truncateKey } from '../lib/format';
import { canEditInvoices, canManageWorkspace } from '../lib/status';
import type { Vendor } from '../types/api';

export function VendorsPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const role = activeWorkspace?.role ?? null;
  const canCreate = canEditInvoices(role);
  const isAdmin = canManageWorkspace(role);

  const [search, setSearch] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [contactDetails, setContactDetails] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [formError, setFormError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const vendorsQuery = useQuery({
    queryKey: ['vendors', activeWorkspace?.id, approvalFilter, search],
    queryFn: () =>
      api.vendors.list({
        isApproved: approvalFilter === 'all' ? undefined : approvalFilter === 'approved',
        search: search.trim() || undefined,
      }),
    enabled: Boolean(activeWorkspace),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.vendors.create({
        name: name.trim(),
        walletAddress: walletAddress.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(contactDetails.trim() ? { contactDetails: contactDetails.trim() } : {}),
      }),
    onSuccess: async () => {
      setCreateOpen(false);
      setName('');
      setEmail('');
      setContactDetails('');
      setWalletAddress('');
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => setFormError(err),
  });

  const toggleApprovalMutation = useMutation({
    mutationFn: ({ id, isApproved }: { id: string; isApproved: boolean }) =>
      api.vendors.update(id, { isApproved }),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => setActionError(err),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.vendors.delete(id),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => setActionError(err),
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError(new Error('Vendor name must be at least 2 characters.'));
      return;
    }
    if (!isStellarPublicKey(walletAddress.trim())) {
      setFormError(new Error('Wallet address must be a valid 56-character Stellar G… public key.'));
      return;
    }
    createMutation.mutate();
  };

  const vendors: Vendor[] = vendorsQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight text-ink">Vendors Registry</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Whitelisted suppliers and verified Stellar Testnet destination wallets. New vendors
            always start unapproved until an ADMIN approves them.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setCreateOpen(true);
            }}
            className="btn-primary"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            Register Vendor
          </button>
        )}
      </div>

      {actionError !== null && <ErrorBanner error={actionError} />}

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor name or wallet..."
            className="input-base py-1.5 pl-8 text-[12.5px]"
          />
        </div>

        <div className="flex items-center gap-1 rounded-control border border-border bg-surface-sunken p-0.5 text-[12px]">
          {(['all', 'approved', 'pending'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setApprovalFilter(key)}
              className={`rounded-[5px] px-2.5 py-1 font-medium transition-colors duration-fast ${
                approvalFilter === key ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {key === 'all' ? 'All' : key === 'approved' ? 'Approved' : 'Unapproved'}
            </button>
          ))}
        </div>
      </div>

      {vendorsQuery.isError && (
        <ErrorBanner error={vendorsQuery.error} onRetry={() => void vendorsQuery.refetch()} />
      )}

      <div className="card overflow-hidden">
        {vendorsQuery.isLoading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : vendors.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Store className="h-5 w-5" strokeWidth={1.5} />}
              title="No vendors registered yet"
              description="Add a vendor with their Stellar Testnet G… wallet address so invoices can pass deterministic policy checks."
              action={
                canCreate ? (
                  <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                    Register Vendor
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken">
                  <th className="label-xs px-4 py-2.5">Vendor</th>
                  <th className="label-xs px-4 py-2.5">Stellar Destination Wallet</th>
                  <th className="label-xs px-4 py-2.5">Status</th>
                  <th className="label-xs px-4 py-2.5">Created</th>
                  <th className="label-xs px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-surface-hover transition-colors duration-fast">
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{v.name}</div>
                      {(v.email || v.contactDetails) && (
                        <div className="mt-0.5 text-[11.5px] text-ink-muted truncate max-w-xs">
                          {v.email || v.contactDetails}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-mono text-xs text-ink">
                        <span title={v.walletAddress}>{truncateKey(v.walletAddress, 6, 6)}</span>
                        <CopyButton value={v.walletAddress} label="Copy vendor wallet address" />
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={v.isApproved ? 'sage' : 'ochre'} dot>
                        {v.isApproved ? 'Approved' : 'Pending Approval'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-muted tabular whitespace-nowrap">
                      {formatDateShort(v.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            toggleApprovalMutation.mutate({
                              id: v.id,
                              isApproved: !v.isApproved,
                            })
                          }
                          disabled={toggleApprovalMutation.isPending}
                          title={
                            isAdmin
                              ? v.isApproved
                                ? 'Revoke vendor approval'
                                : 'Approve vendor for payments'
                              : 'ADMIN role required (backend returns 403 otherwise)'
                          }
                          className={
                            v.isApproved
                              ? 'btn-secondary py-1 px-2.5 text-xs'
                              : 'btn-primary py-1 px-2.5 text-xs'
                          }
                        >
                          {v.isApproved ? (
                            <>
                              <ShieldOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Revoke
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                              Approve
                            </>
                          )}
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => deleteMutation.mutate(v.id)}
                            disabled={deleteMutation.isPending}
                            aria-label={`Delete ${v.name}`}
                            className="rounded-control p-1.5 text-ink-muted hover:bg-[#D64545]/12 hover:text-[#EA7272] transition-colors duration-fast"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        title="Register Vendor"
        subtitle="New vendors are created unapproved (isApproved: false) until an ADMIN verifies and approves them."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError !== null && <ErrorBanner error={formError} />}
          <div>
            <label htmlFor="v-name" className="label-xs mb-1.5 block">
              Legal Vendor Name
            </label>
            <input
              id="v-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Kaveri Cloud Systems Pvt Ltd"
              className="input-base"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="v-wallet" className="label-xs mb-1.5 block">
              Stellar Testnet Destination Wallet
            </label>
            <input
              id="v-wallet"
              type="text"
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value.trim())}
              placeholder="G… (56-character Stellar Ed25519 public key)"
              className="input-base font-mono text-[12.5px]"
            />
          </div>
          <div>
            <label htmlFor="v-email" className="label-xs mb-1.5 block">
              Finance Contact Email <span className="normal-case text-ink-dim">(optional)</span>
            </label>
            <input
              id="v-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g., billing@kaveri.in"
              className="input-base"
            />
          </div>
          <div>
            <label htmlFor="v-contact" className="label-xs mb-1.5 block">
              GSTIN / Address Notes <span className="normal-case text-ink-dim">(optional)</span>
            </label>
            <textarea
              id="v-contact"
              rows={2}
              value={contactDetails}
              onChange={(e) => setContactDetails(e.target.value)}
              placeholder="e.g., GSTIN 29AAFCS8291M1Z5 · Marathahalli, Bengaluru"
              className="input-base resize-none font-mono text-[12px]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Saving…' : 'Register Vendor'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
