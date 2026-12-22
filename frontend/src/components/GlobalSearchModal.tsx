import { useQuery } from '@tanstack/react-query';
import {
  FileText,
  Receipt,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatAmountDisplay } from '../lib/money';
import { INVOICE_STATUS_META, PAYMENT_STATUS_META } from '../lib/status';
import { Badge } from './Badge';

export function GlobalSearchModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { activeWorkspace } = useAuth();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const invoicesQuery = useQuery({
    queryKey: ['invoices', activeWorkspace?.id],
    queryFn: () => api.invoices.list(),
    enabled: open && Boolean(activeWorkspace),
    staleTime: 15_000,
  });

  const vendorsQuery = useQuery({
    queryKey: ['vendors', activeWorkspace?.id],
    queryFn: () => api.vendors.list(),
    enabled: open && Boolean(activeWorkspace),
    staleTime: 15_000,
  });

  const paymentsQuery = useQuery({
    queryKey: ['payments', activeWorkspace?.id],
    queryFn: () => api.payments.list(),
    enabled: open && Boolean(activeWorkspace),
    staleTime: 15_000,
  });

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    const invoices = (invoicesQuery.data ?? []).filter((inv) => {
      if (!q) return true;
      return (
        (inv.invoiceNumber ?? '').toLowerCase().includes(q) ||
        (inv.vendorName ?? '').toLowerCase().includes(q) ||
        (inv.description ?? '').toLowerCase().includes(q) ||
        (inv.destinationWallet ?? '').toLowerCase().includes(q) ||
        inv.id.toLowerCase().includes(q)
      );
    });

    const vendors = (vendorsQuery.data ?? []).filter((v) => {
      if (!q) return false;
      return (
        v.name.toLowerCase().includes(q) ||
        v.walletAddress.toLowerCase().includes(q) ||
        (v.email ?? '').toLowerCase().includes(q)
      );
    });

    const payments = (paymentsQuery.data ?? []).filter((p) => {
      if (!q) return false;
      return (
        p.id.toLowerCase().includes(q) ||
        (p.transactionHash ?? '').toLowerCase().includes(q) ||
        p.destination.toLowerCase().includes(q)
      );
    });

    return {
      invoices: invoices.slice(0, 6),
      vendors: vendors.slice(0, 4),
      payments: payments.slice(0, 4),
    };
  }, [invoicesQuery.data, vendorsQuery.data, paymentsQuery.data, q]);

  if (!open) return null;

  const isEmpty =
    results.invoices.length === 0 &&
    results.vendors.length === 0 &&
    results.payments.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-20 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
    >
      <div
        className="card w-full max-w-xl overflow-hidden bg-surface"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.6} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoices, vendors, GSTINs, Stellar keys, or tx hashes..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-dim outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
            aria-label="Close search"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto divide-y divide-border">
          {!q && (
            <div className="p-2">
              <div className="label-xs px-2.5 py-1.5">Quick Navigation</div>
              {[
                { label: 'Invoices & Operations Queue', path: '/', icon: FileText },
                { label: 'New Invoice Intake', path: '/invoices/new', icon: Receipt },
                { label: 'Vendors Directory', path: '/vendors', icon: Store },
                { label: 'Policies & Spending Limits', path: '/policies', icon: ShieldCheck },
                { label: 'Stellar Payments', path: '/payments', icon: Rocket },
                { label: 'Workspace Settings', path: '/settings', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => {
                      navigate(item.path);
                      onClose();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-[13px] text-ink transition-colors duration-fast hover:bg-surface-hover"
                  >
                    <Icon className="h-4 w-4 text-ink-muted" strokeWidth={1.5} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {results.invoices.length > 0 && (
            <div className="p-2">
              <div className="label-xs px-2.5 py-1.5">Invoices</div>
              {results.invoices.map((inv) => {
                const meta = INVOICE_STATUS_META[inv.status];
                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => {
                      navigate(`/invoices/${inv.id}`);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-control px-2.5 py-2 text-left transition-colors duration-fast hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-ink tabular">
                          {inv.invoiceNumber || inv.id.slice(0, 8)}
                        </span>
                        <span className="truncate text-[13px] text-ink-muted">
                          {inv.vendorName || 'Unassigned vendor'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-xs text-ink tabular">
                        {inv.amount ? `${formatAmountDisplay(inv.amount)} ${inv.assetCode}` : '—'}
                      </span>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {results.vendors.length > 0 && (
            <div className="p-2">
              <div className="label-xs px-2.5 py-1.5">Vendors</div>
              {results.vendors.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    navigate('/vendors');
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-control px-2.5 py-2 text-left transition-colors duration-fast hover:bg-surface-hover"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] text-ink">{v.name}</div>
                    <div className="truncate font-mono text-[11px] text-ink-muted">
                      {v.walletAddress}
                    </div>
                  </div>
                  <Badge tone={v.isApproved ? 'sage' : 'ochre'}>
                    {v.isApproved ? 'Approved' : 'Unapproved'}
                  </Badge>
                </button>
              ))}
            </div>
          )}

          {results.payments.length > 0 && (
            <div className="p-2">
              <div className="label-xs px-2.5 py-1.5">Stellar Payments</div>
              {results.payments.map((p) => {
                const meta = PAYMENT_STATUS_META[p.status];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      navigate(`/payments/${p.id}`);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-control px-2.5 py-2 text-left transition-colors duration-fast hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-ink tabular">
                        {p.id.slice(0, 8)} · {formatAmountDisplay(p.amount)} {p.asset}
                      </div>
                      <div className="truncate font-mono text-[11px] text-ink-muted">
                        {p.transactionHash || 'No tx hash yet'}
                      </div>
                    </div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </button>
                );
              })}
            </div>
          )}

          {q && isEmpty && (
            <div className="px-4 py-8 text-center text-[13px] text-ink-muted">
              No matching invoices, vendors, or payments for "{query}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
