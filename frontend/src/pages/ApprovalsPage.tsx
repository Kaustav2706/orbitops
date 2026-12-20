import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, ExternalLink, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateTimeUtc } from '../lib/format';
import { formatAmountDisplay } from '../lib/money';
import { APPROVAL_STATUS_META, canApproveInvoices } from '../lib/status';
import type { ApprovalRequest } from '../types/api';

export function ApprovalsPage() {
  const { user, activeWorkspace } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canDecide = canApproveInvoices(activeWorkspace?.role ?? null);

  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [rejectTarget, setRejectTarget] = useState<ApprovalRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);

  const pendingQuery = useQuery({
    queryKey: ['approvals', 'pending', activeWorkspace?.id],
    queryFn: () => api.approvals.pending(),
    enabled: Boolean(activeWorkspace),
  });

  const historyQuery = useQuery({
    queryKey: ['approvals', 'history', activeWorkspace?.id],
    queryFn: () => api.approvals.history(),
    enabled: Boolean(activeWorkspace) && tab === 'history',
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => api.approvals.approve(id),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => setActionError(err),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.approvals.reject(id, reason),
    onSuccess: async () => {
      setActionError(null);
      setRejectTarget(null);
      setRejectReason('');
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => setActionError(err),
  });

  const items = tab === 'pending' ? (pendingQuery.data ?? []) : (historyQuery.data ?? []);
  const activeQuery = tab === 'pending' ? pendingQuery : historyQuery;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight text-ink">Approvals Queue</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Human authorization gate before unsigned Stellar XDR preparation. Self-approval is
            blocked unless explicitly permitted by workspace policy.
          </p>
        </div>
      </div>

      {actionError !== null && <ErrorBanner error={actionError} />}

      <div className="flex items-center gap-1 border-b border-border">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`relative px-3 pb-2.5 pt-1 text-[13px] font-medium transition-colors duration-fast ${
            tab === 'pending' ? 'text-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Pending Review{' '}
          <span className="font-mono text-[11.5px] text-ink-dim tabular">
            ({pendingQuery.data?.length ?? 0})
          </span>
          {tab === 'pending' && (
            <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-terracotta" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`relative px-3 pb-2.5 pt-1 text-[13px] font-medium transition-colors duration-fast ${
            tab === 'history' ? 'text-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Decision History
          {tab === 'history' && (
            <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-terracotta" />
          )}
        </button>
      </div>

      {activeQuery.isError && (
        <ErrorBanner error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />
      )}

      <div className="card overflow-hidden">
        {activeQuery.isLoading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : items.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />}
              title={tab === 'pending' ? 'Approval queue is clear' : 'No approval decisions yet'}
              description={
                tab === 'pending'
                  ? 'Invoices submitted after policy evaluation will appear here for human sign-off.'
                  : 'Completed approve and reject decisions are recorded permanently here.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken">
                  <th className="label-xs px-4 py-2.5">Invoice</th>
                  <th className="label-xs px-4 py-2.5">Vendor</th>
                  <th className="label-xs px-4 py-2.5 text-right">Amount</th>
                  <th className="label-xs px-4 py-2.5">Requested By</th>
                  <th className="label-xs px-4 py-2.5">Votes / Status</th>
                  <th className="label-xs px-4 py-2.5">Created</th>
                  <th className="label-xs px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((req) => {
                  const statusMeta = APPROVAL_STATUS_META[req.status];
                  const isRequesterSelf = user?.id === req.requestedBy;
                  const approvedCount = req.decisions.filter((d) => d.decision === 'APPROVED').length;
                  return (
                    <tr key={req.id} className="hover:bg-surface-hover transition-colors duration-fast">
                      <td className="px-4 py-3 font-mono text-xs text-ink tabular whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/invoices/${req.invoiceId}`)}
                          className="inline-flex items-center gap-1 hover:text-terracotta transition-colors duration-fast"
                        >
                          {req.invoice.invoiceNumber ?? req.invoiceId.slice(0, 8)}
                          <ExternalLink className="h-3 w-3 text-ink-dim" strokeWidth={1.5} />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-ink max-w-[220px] truncate">
                        {req.invoice.vendorName || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-ink tabular whitespace-nowrap">
                        {req.invoice.amount
                          ? `${formatAmountDisplay(req.invoice.amount)} ${req.invoice.assetCode}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-[12.5px] text-ink-muted">
                        <div>{req.requester.name}</div>
                        {isRequesterSelf && (
                          <span className="font-mono text-[10px] text-[#E8B44B]">You requested</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          <span className="font-mono text-[11px] text-ink-dim tabular">
                            {approvedCount}/{req.requiredApprovals}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-ink-muted tabular whitespace-nowrap">
                        {formatDateTimeUtc(req.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {req.status === 'PENDING' && canDecide ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(req);
                                setRejectReason('');
                              }}
                              className="btn-danger py-1 px-2.5 text-xs"
                            >
                              <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => approveMutation.mutate(req.id)}
                              disabled={approveMutation.isPending}
                              title={
                                isRequesterSelf
                                  ? 'Policy may block self-approval unless enabled by ADMIN'
                                  : 'Approve invoice'
                              }
                              className="btn-primary py-1 px-2.5 text-xs"
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                              Approve
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate(`/invoices/${req.invoiceId}`)}
                            className="btn-secondary py-1 px-2.5 text-xs"
                          >
                            Review
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(rejectTarget)}
        title="Reject Approval Request"
        subtitle="Provide a clear audit reason (minimum 3 characters)."
        onClose={() => setRejectTarget(null)}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="reject-reason" className="label-xs mb-1.5 block">
              Rejection Reason
            </label>
            <textarea
              id="reject-reason"
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g., Destination wallet does not match registered vendor treasury account"
              className="input-base resize-none"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              disabled={rejectReason.trim().length < 3 || rejectMutation.isPending}
              onClick={() =>
                rejectTarget &&
                rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason.trim() })
              }
              className="btn-danger"
            >
              {rejectMutation.isPending ? 'Rejecting…' : 'Confirm Reject'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
