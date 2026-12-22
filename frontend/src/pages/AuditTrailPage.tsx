import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, History, Search } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../components/Badge';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateTimeUtc } from '../lib/format';
import { canViewAudit } from '../lib/status';

function getActionTone(action: string): 'sage' | 'ochre' | 'crimson' | 'slate' {
  const upper = action.toUpperCase();
  if (upper.includes('FAIL') || upper.includes('REJECT') || upper.includes('EXPIRE')) {
    return 'crimson';
  }
  if (upper.includes('CONFIRM') || upper.includes('APPROV') || upper.includes('VERIF')) {
    return 'sage';
  }
  if (upper.includes('SUBMIT') || upper.includes('RECONCIL') || upper.includes('CORRECTION')) {
    return 'ochre';
  }
  return 'slate';
}

export function AuditTrailPage() {
  const { activeWorkspace } = useAuth();
  const hasRoleAccess = canViewAudit(activeWorkspace?.role ?? null);

  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const limit = 25;

  const auditQuery = useQuery({
    queryKey: ['audit', activeWorkspace?.id, page, actionFilter, entityTypeFilter],
    queryFn: () =>
      api.audit.list({
        page,
        limit,
        order: 'desc',
        action: actionFilter.trim() || undefined,
        entityType: entityTypeFilter.trim() || undefined,
      }),
    enabled: Boolean(activeWorkspace) && hasRoleAccess,
    retry: false,
  });

  const items = auditQuery.data?.items ?? [];
  const pagination = auditQuery.data?.pagination;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[19px] font-semibold tracking-tight text-ink">Audit Trail</h1>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Append-only, workspace-scoped log of invoice changes, policy checks, approvals, and
          Stellar payment lifecycle events. Restricted to ADMIN and APPROVER roles.
        </p>
      </div>

      {!hasRoleAccess && !auditQuery.isError && (
        <div className="rounded-card border border-[#D99B26]/30 bg-[#D99B26]/10 px-4 py-3 text-[13px] text-[#E8B44B]">
          Your role ({activeWorkspace?.role}) does not have audit read permission. The backend API
          enforces this strictly.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-dim"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Exact action (e.g., PAYMENT_CONFIRMED)"
            className="input-base py-1.5 pl-8 font-mono text-[12px]"
          />
        </div>
        <select
          aria-label="Filter by entity type"
          value={entityTypeFilter}
          onChange={(e) => {
            setEntityTypeFilter(e.target.value);
            setPage(1);
          }}
          className="input-base w-auto py-1.5 px-2.5 text-[12.5px]"
        >
          <option value="">All Entities</option>
          <option value="Invoice">Invoice</option>
          <option value="Vendor">Vendor</option>
          <option value="WorkspacePolicy">WorkspacePolicy</option>
          <option value="ApprovalRequest">ApprovalRequest</option>
          <option value="Payment">Payment</option>
          <option value="PaymentReceipt">PaymentReceipt</option>
        </select>
      </div>

      {auditQuery.isError && (
        <ErrorBanner
          error={auditQuery.error}
          onRetry={() => void auditQuery.refetch()}
        />
      )}

      <div className="card overflow-hidden">
        {auditQuery.isLoading ? (
          <TableSkeleton rows={8} cols={4} />
        ) : items.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<History className="h-5 w-5" strokeWidth={1.5} />}
              title="No audit events found"
              description={
                actionFilter || entityTypeFilter
                  ? 'Clear your filters to inspect all recorded workspace events.'
                  : 'Events will be logged automatically as invoices move through intake, policy, approval, and settlement.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken">
                  <th className="label-xs px-4 py-2.5">Timestamp</th>
                  <th className="label-xs px-4 py-2.5">Actor</th>
                  <th className="label-xs px-4 py-2.5">Action</th>
                  <th className="label-xs px-4 py-2.5">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((ev) => (
                  <tr key={ev.id} className="hover:bg-surface-hover transition-colors duration-fast">
                    <td className="px-4 py-3 font-mono text-[11.5px] text-ink-muted tabular whitespace-nowrap">
                      {formatDateTimeUtc(ev.createdAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {ev.actor ? (
                        <div>
                          <div className="text-ink">{ev.actor.name}</div>
                          <div className="font-mono text-[10.5px] text-ink-dim">
                            {ev.actor.email}
                          </div>
                        </div>
                      ) : (
                        <span className="text-ink-muted">Policy Engine / System</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={getActionTone(ev.action)} mono>
                        {ev.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-ink-muted">
                      <span className="text-ink">{ev.entityType}</span>{' '}
                      <span>{ev.entityId.slice(0, 12)}…</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 0 && (
          <div className="flex items-center justify-between border-t border-border bg-surface-sunken px-4 py-2.5 text-[12px] text-ink-muted">
            <span className="font-mono tabular">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!pagination.hasPreviousPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary py-1 px-2 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Prev
              </button>
              <button
                type="button"
                disabled={!pagination.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary py-1 px-2 text-xs"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
