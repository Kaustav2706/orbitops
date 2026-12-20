import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Rocket } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { EmptyState, ErrorBanner, TableSkeleton } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateTimeUtc, truncateKey } from '../lib/format';
import { formatAmountDisplay } from '../lib/money';
import { PAYMENT_STATUS_META } from '../lib/status';

export function PaymentsListPage() {
  const { activeWorkspace } = useAuth();
  const navigate = useNavigate();

  const paymentsQuery = useQuery({
    queryKey: ['payments', activeWorkspace?.id],
    queryFn: () => api.payments.list(),
    enabled: Boolean(activeWorkspace),
    refetchInterval: 15_000,
  });

  const payments = paymentsQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[19px] font-semibold tracking-tight text-ink">Stellar Payments</h1>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Prepared XDR envelopes, Freighter-signed submissions, and Horizon-verified Testnet USDC
          settlements.
        </p>
      </div>

      {paymentsQuery.isError && (
        <ErrorBanner error={paymentsQuery.error} onRetry={() => void paymentsQuery.refetch()} />
      )}

      <div className="card overflow-hidden">
        {paymentsQuery.isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : payments.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Rocket className="h-5 w-5" strokeWidth={1.5} />}
              title="No Stellar payments prepared yet"
              description="Once an invoice is approved, click Prepare Stellar XDR on its review page to begin non-custodial signing."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken">
                  <th className="label-xs px-4 py-2.5">Payment ID</th>
                  <th className="label-xs px-4 py-2.5 text-right">Amount</th>
                  <th className="label-xs px-4 py-2.5">Destination</th>
                  <th className="label-xs px-4 py-2.5">Tx Hash</th>
                  <th className="label-xs px-4 py-2.5">Status</th>
                  <th className="label-xs px-4 py-2.5">Prepared</th>
                  <th className="label-xs px-4 py-2.5 text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((p) => {
                  const meta = PAYMENT_STATUS_META[p.status];
                  return (
                    <tr
                      key={p.id}
                      onClick={() => navigate(`/payments/${p.id}`)}
                      className="cursor-pointer hover:bg-surface-hover transition-colors duration-fast"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-ink tabular whitespace-nowrap">
                        #{p.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-ink tabular whitespace-nowrap">
                        {formatAmountDisplay(p.amount)}{' '}
                        <span className="text-ink-muted">{p.asset}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                        {truncateKey(p.destination, 5, 5)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                        {p.transactionHash ? truncateKey(p.transactionHash, 6, 6) : 'Pending'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={meta.tone} dot>
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-ink-muted tabular whitespace-nowrap">
                        {formatDateTimeUtc(p.preparedAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ArrowUpRight className="inline h-4 w-4 text-ink-muted" strokeWidth={1.5} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
