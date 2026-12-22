import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  MoreHorizontal,
  Plus,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { CardSkeleton, EmptyState, ErrorBanner, TableSkeleton } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateShort, formatDurationCompact } from '../lib/format';
import { formatAmountDisplay, formatBaseUnitsDisplay, sumDecimalStrings } from '../lib/money';
import { INVOICE_STATUS_META } from '../lib/status';
import type { Invoice, InvoiceStatus } from '../types/api';

type QueueTab = 'all' | 'pending' | 'review' | 'approved' | 'settled';

const TAB_FILTERS: Record<QueueTab, (status: InvoiceStatus) => boolean> = {
  all: () => true,
  pending: (s) => s === 'PENDING_APPROVAL',
  review: (s) => s === 'DRAFT' || s === 'EXTRACTED' || s === 'NEEDS_CORRECTION' || s === 'BLOCKED' || s === 'READY_FOR_APPROVAL',
  approved: (s) => s === 'APPROVED' || s === 'PAYMENT_PREPARED' || s === 'SUBMITTED' || s === 'RECONCILIATION_REQUIRED',
  settled: (s) => s === 'CONFIRMED',
};

function getPolicyCheckBadge(inv: Invoice): { label: string; tone: 'sage' | 'ochre' | 'crimson' | 'neutral' } {
  if (inv.policyStatus === 'BLOCKED') return { label: 'BLOCKED', tone: 'crimson' };
  if (inv.policyStatus === 'NEEDS_APPROVAL') return { label: 'APPROVAL REQ', tone: 'ochre' };
  if (inv.policyStatus === 'ALLOWED') return { label: 'PASSED', tone: 'sage' };
  if (inv.status === 'BLOCKED') return { label: 'BLOCKED', tone: 'crimson' };
  if (inv.status === 'NEEDS_CORRECTION') return { label: 'RISK REVIEW', tone: 'ochre' };
  if (inv.status === 'DRAFT') return { label: 'UNCHECKED', tone: 'neutral' };
  if (inv.status === 'REJECTED' || inv.status === 'FAILED') return { label: 'FAILED', tone: 'crimson' };
  if (inv.vendor && !inv.vendor.isApproved) return { label: 'UNAPPROVED VENDOR', tone: 'ochre' };
  return { label: 'UNCHECKED', tone: 'neutral' };
}

function escapeCsvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function DashboardPage() {
  const { activeWorkspace } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<QueueTab>('all');
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [riskOnly, setRiskOnly] = useState(false);

  const invoicesQuery = useQuery({
    queryKey: ['invoices', activeWorkspace?.id],
    queryFn: () => api.invoices.list(),
    enabled: Boolean(activeWorkspace),
    refetchInterval: 30_000,
  });

  const paymentsQuery = useQuery({
    queryKey: ['payments', activeWorkspace?.id],
    queryFn: () => api.payments.list(),
    enabled: Boolean(activeWorkspace),
    refetchInterval: 30_000,
  });

  const invoices = useMemo(() => invoicesQuery.data ?? [], [invoicesQuery.data]);
  const payments = useMemo(() => paymentsQuery.data ?? [], [paymentsQuery.data]);

  const kpis = useMemo(() => {
    const pendingApprovals = invoices.filter((i) => i.status === 'PENDING_APPROVAL').length;
    const flaggedCount = invoices.filter(
      (i) => i.status === 'NEEDS_CORRECTION' || i.status === 'BLOCKED',
    ).length;

    const confirmedPayments = payments.filter((p) => p.status === 'CONFIRMED');
    const settledUnits = sumDecimalStrings(confirmedPayments.map((p) => p.amount));

    const verifyDurations: number[] = [];
    for (const p of confirmedPayments) {
      if (p.submittedAt && p.confirmedAt) {
        const diff = new Date(p.confirmedAt).getTime() - new Date(p.submittedAt).getTime();
        if (diff > 0) verifyDurations.push(diff);
      }
    }
    const avgVerifyMs =
      verifyDurations.length > 0
        ? verifyDurations.reduce((a, b) => a + b, 0) / verifyDurations.length
        : 0;

    return {
      pendingApprovals,
      flaggedCount,
      settledCount: confirmedPayments.length,
      settledDisplay: formatBaseUnitsDisplay(settledUnits, { indianGrouping: true, minDecimals: 2 }),
      avgVerifyDisplay: avgVerifyMs > 0 ? formatDurationCompact(avgVerifyMs) : '—',
      totalInvoices: invoices.length,
    };
  }, [invoices, payments]);

  const tabCounts = useMemo(
    () => ({
      all: invoices.length,
      pending: invoices.filter((i) => TAB_FILTERS.pending(i.status)).length,
      review: invoices.filter((i) => TAB_FILTERS.review(i.status)).length,
      approved: invoices.filter((i) => TAB_FILTERS.approved(i.status)).length,
      settled: invoices.filter((i) => TAB_FILTERS.settled(i.status)).length,
    }),
    [invoices],
  );

  const vendorOptions = useMemo(() => {
    const names = new Set<string>();
    for (const inv of invoices) {
      if (inv.vendorName) names.add(inv.vendorName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (!TAB_FILTERS[tab](inv.status)) return false;
      if (vendorFilter !== 'all' && inv.vendorName !== vendorFilter) return false;
      if (
        riskOnly &&
        inv.status !== 'BLOCKED' &&
        inv.status !== 'NEEDS_CORRECTION' &&
        !(inv.vendor && !inv.vendor.isApproved)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (inv.invoiceNumber ?? '').toLowerCase().includes(q) ||
        (inv.vendorName ?? '').toLowerCase().includes(q) ||
        (inv.description ?? '').toLowerCase().includes(q) ||
        (inv.destinationWallet ?? '').toLowerCase().includes(q) ||
        inv.id.toLowerCase().includes(q)
      );
    });
  }, [invoices, tab, vendorFilter, riskOnly, search]);

  const pipeline = useMemo(() => {
    const countIntake = invoices.length;
    const countExtracted = invoices.filter((i) => i.status !== 'DRAFT').length;
    const countApproval = invoices.filter(
      (i) =>
        i.status === 'READY_FOR_APPROVAL' ||
        i.status === 'PENDING_APPROVAL' ||
        i.status === 'APPROVED' ||
        i.status === 'PAYMENT_PREPARED' ||
        i.status === 'SUBMITTED' ||
        i.status === 'CONFIRMED',
    ).length;
    const countSigning = payments.filter((p) =>
      p.status === 'PREPARED' || p.status === 'SUBMISSION_PENDING' || p.status === 'SUBMITTED' || p.status === 'CONFIRMED',
    ).length;
    const countSettled = payments.filter((p) => p.status === 'CONFIRMED').length;

    let activeIndex = 0;
    if (countSettled > 0) activeIndex = 4;
    else if (countSigning > 0) activeIndex = 3;
    else if (tabCounts.pending > 0 || countApproval > 0) activeIndex = 2;
    else if (countExtracted > 0) activeIndex = 1;

    return [
      { step: 1, title: 'Document Intake', meta: `${countIntake} total`, done: countIntake > 0, active: activeIndex === 0 },
      { step: 2, title: 'AI Field Extraction', meta: `${countExtracted} processed`, done: countExtracted > 0 && activeIndex > 1, active: activeIndex === 1 },
      { step: 3, title: 'Policy & Human Approval', meta: `${tabCounts.pending} pending`, done: activeIndex > 2, active: activeIndex === 2 },
      { step: 4, title: 'Stellar XDR Signing', meta: `${countSigning} prepared`, done: activeIndex > 3, active: activeIndex === 3 },
      { step: 5, title: 'On-Chain Settlement', meta: `${countSettled} confirmed`, done: countSettled > 0 && activeIndex === 4, active: activeIndex === 4 && countSettled === 0 },
    ];
  }, [invoices, payments, tabCounts.pending]);

  const handleExportCsv = () => {
    const header = ['Invoice ID', 'Invoice Number', 'Vendor', 'Amount', 'Asset', 'Status', 'Due Date', 'Destination Wallet'];
    const rows = filtered.map((inv) => [
      inv.id,
      inv.invoiceNumber ?? '',
      inv.vendorName ?? '',
      inv.amount ?? '',
      inv.assetCode,
      inv.status,
      inv.dueDate ? inv.dueDate.slice(0, 10) : '',
      inv.destinationWallet ?? '',
    ]);
    const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `orbitops-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{ key: QueueTab; label: string; count: number }> = [
    { key: 'all', label: 'All Invoices', count: tabCounts.all },
    { key: 'pending', label: 'Pending Approval', count: tabCounts.pending },
    { key: 'review', label: 'In Review', count: tabCounts.review },
    { key: 'approved', label: 'Approved', count: tabCounts.approved },
    { key: 'settled', label: 'Settled', count: tabCounts.settled },
  ];

  const settledRatioPct =
    kpis.totalInvoices > 0 ? Math.min(100, Math.round((tabCounts.settled / kpis.totalInvoices) * 100)) : 0;

  return (
    <div className="flex min-h-[calc(100vh-5.5rem)] flex-col justify-between gap-5">
      <div className="space-y-5">
        {invoicesQuery.isError && (
          <ErrorBanner
            error={invoicesQuery.error}
            onRetry={() => void invoicesQuery.refetch()}
          />
        )}
        {paymentsQuery.isError && (
          <ErrorBanner
            error={paymentsQuery.error}
            title="Could not load payment metrics"
            onRetry={() => void paymentsQuery.refetch()}
          />
        )}

        {/* 3 Crisp Flat KPI Cards */}
        <section className="grid gap-4 md:grid-cols-3" aria-label="Workspace metrics">
          {invoicesQuery.isLoading || paymentsQuery.isLoading ? (
            <>
              <CardSkeleton height="h-[116px]" />
              <CardSkeleton height="h-[116px]" />
              <CardSkeleton height="h-[116px]" />
            </>
          ) : (
            <>
              <div className="card flex flex-col justify-between p-4">
                <div className="label-xs">Pending Approvals</div>
                <div className="mt-2 font-mono text-[28px] font-semibold leading-none tracking-tight text-ink tabular">
                  {kpis.pendingApprovals}
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[12px] text-ink-muted">
                  <span>
                    {kpis.flaggedCount > 0 ? (
                      <span className="text-[#E8B44B]">{kpis.flaggedCount} flagged</span>
                    ) : (
                      '0 flagged'
                    )}{' '}
                    · {tabCounts.review} awaiting review
                  </span>
                </div>
              </div>

              <div className="card flex flex-col justify-between p-4">
                <div className="label-xs">Settled Volume</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-[26px] font-semibold leading-none tracking-tight text-ink tabular">
                    {kpis.settledDisplay}
                  </span>
                  <span className="font-mono text-[13px] font-medium text-ink-muted">USDC</span>
                </div>
                <div className="mt-2.5 space-y-1.5">
                  <div className="text-[12px] text-ink-muted tabular">
                    Stellar Testnet · {kpis.settledCount} transaction{kpis.settledCount === 1 ? '' : 's'} settled
                  </div>
                  <div className="h-[3px] w-full overflow-hidden rounded-full bg-border">
                    <div
                      className="h-full bg-sage transition-all duration-300"
                      style={{ width: `${settledRatioPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="card flex flex-col justify-between p-4">
                <div className="label-xs">Avg Verification Time</div>
                <div className="mt-2 font-mono text-[28px] font-semibold leading-none tracking-tight text-ink tabular">
                  {kpis.avgVerifyDisplay}
                </div>
                <div className="mt-2.5 text-[12px] text-ink-muted tabular">
                  {kpis.settledCount > 0
                    ? `Measured from submission to Horizon confirmation`
                    : 'No confirmed settlements yet'}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Tabs + Toolbar + High-Density Table */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
            <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Invoice status filters">
              {tabs.map((t) => {
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.key)}
                    className={`relative px-3 pb-2.5 pt-1 text-[13px] font-medium transition-colors duration-fast whitespace-nowrap ${
                      active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t.label}{' '}
                    <span className="font-mono text-[11.5px] text-ink-dim tabular">({t.count})</span>
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-terracotta" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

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
                placeholder="Filter invoice #, vendor, or wallet..."
                className="input-base py-1.5 pl-8 text-[12.5px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by vendor"
                value={vendorFilter}
                onChange={(e) => setVendorFilter(e.target.value)}
                className="input-base w-auto py-1.5 px-2.5 text-[12.5px]"
              >
                <option value="all">All Vendors</option>
                {vendorOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setRiskOnly((prev) => !prev)}
                className={`btn-secondary py-1.5 px-2.5 text-[12.5px] ${
                  riskOnly ? 'border-[#D99B26]/50 bg-[#D99B26]/12 text-[#E8B44B]' : ''
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                Policy Risk Only
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filtered.length === 0}
                className="btn-secondary py-1.5 px-2.5 text-[12.5px]"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                Export CSV
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            {invoicesQuery.isLoading ? (
              <TableSkeleton rows={6} cols={6} />
            ) : filtered.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<FileText className="h-5 w-5" strokeWidth={1.5} />}
                  title={invoices.length === 0 ? 'No invoices in this workspace' : 'No matching invoices'}
                  description={
                    invoices.length === 0
                      ? 'Upload a PDF/image invoice or enter one manually to start AI extraction, policy verification, and Stellar Testnet settlement.'
                      : 'Adjust your status tab, search query, or vendor filter to see other invoices.'
                  }
                  action={
                    invoices.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => navigate('/invoices/new')}
                        className="btn-primary"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                        Create Invoice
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
                      <th className="label-xs px-4 py-2.5">Invoice ID</th>
                      <th className="label-xs px-4 py-2.5">Vendor</th>
                      <th className="label-xs px-4 py-2.5 text-right">Amount (USDC)</th>
                      <th className="label-xs px-4 py-2.5">Policy Check</th>
                      <th className="label-xs px-4 py-2.5">Due Date</th>
                      <th className="label-xs px-4 py-2.5">Status</th>
                      <th className="label-xs px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filtered.map((inv) => {
                      const statusMeta = INVOICE_STATUS_META[inv.status];
                      const policyBadge = getPolicyCheckBadge(inv);
                      return (
                        <tr
                          key={inv.id}
                          onClick={() => navigate(`/invoices/${inv.id}`)}
                          className="cursor-pointer transition-colors duration-fast hover:bg-surface-hover"
                        >
                          <td className="px-4 py-3 font-mono text-[12.5px] text-ink tabular whitespace-nowrap">
                            {inv.invoiceNumber ? inv.invoiceNumber : `#${inv.id.slice(0, 8)}`}
                          </td>
                          <td className="px-4 py-3 text-ink max-w-[260px] truncate">
                            {inv.vendorName || inv.vendor?.name || (
                              <span className="text-ink-dim">Pending extraction</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[12.5px] text-ink tabular whitespace-nowrap">
                            {inv.amount ? (
                              <>
                                {formatAmountDisplay(inv.amount)}{' '}
                                <span className="text-ink-muted">{inv.assetCode}</span>
                              </>
                            ) : (
                              <span className="text-ink-dim">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge tone={policyBadge.tone}>{policyBadge.label}</Badge>
                          </td>
                          <td className="px-4 py-3 font-mono text-[12px] text-ink-muted tabular whitespace-nowrap">
                            {formatDateShort(inv.dueDate)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge tone={statusMeta.tone} dot={inv.status !== 'CONFIRMED'}>
                              {inv.status === 'CONFIRMED' && (
                                <CheckCircle2 className="h-3 w-3 text-[#6EBE8E]" strokeWidth={1.8} />
                              )}
                              {statusMeta.label}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/invoices/${inv.id}`);
                              }}
                              aria-label={`Open invoice ${inv.invoiceNumber ?? inv.id}`}
                              className="inline-flex items-center justify-center rounded-control p-1 text-ink-muted hover:bg-surface-raised hover:text-ink"
                            >
                              <MoreHorizontal className="h-4 w-4" strokeWidth={1.6} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom 5-Stage Live Pipeline Strip */}
      <section className="card overflow-hidden bg-surface-sunken" aria-label="Live invoice pipeline">
        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-5 sm:divide-y-0 sm:divide-x">
          {pipeline.map((stage, idx) => (
            <div
              key={stage.step}
              className={`relative px-4 py-3 transition-colors duration-fast ${
                stage.active ? 'bg-terracotta/5' : ''
              }`}
            >
              {stage.active && (
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-terracotta" />
              )}
              {stage.done && !stage.active && (
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-sage/70" />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-dim">
                  Stage {stage.step}
                </span>
                {idx < pipeline.length - 1 && (
                  <ArrowRight className="hidden h-3 w-3 text-ink-dim sm:block" strokeWidth={1.5} />
                )}
              </div>
              <div
                className={`mt-1 text-[12px] font-medium truncate ${
                  stage.active
                    ? 'text-[#E97D5E]'
                    : stage.done
                      ? 'text-ink'
                      : 'text-ink-muted'
                }`}
              >
                {stage.title}
              </div>
              <div className="mt-0.5 font-mono text-[10.5px] text-ink-dim tabular">
                {stage.meta}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
