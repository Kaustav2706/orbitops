import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '../components/Badge';
import { CardSkeleton, ErrorBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateTimeUtc } from '../lib/format';
import {
  isValidNonNegativeDecimal,
  isValidPositiveDecimal,
  parseDecimalToBaseUnits,
} from '../lib/money';
import { canManageWorkspace } from '../lib/status';

export function PoliciesPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = canManageWorkspace(activeWorkspace?.role ?? null);

  const [maxSinglePaymentLimit, setMaxSinglePaymentLimit] = useState('0');
  const [requireApprovalAbove, setRequireApprovalAbove] = useState('0');
  const [autoApproveLimit, setAutoApproveLimit] = useState('0');
  const [minApprovers, setMinApprovers] = useState('1');
  const [allowSelfApproval, setAllowSelfApproval] = useState(false);
  const [requireApprovedVendor, setRequireApprovedVendor] = useState(true);
  const [requireCompleteExtraction, setRequireCompleteExtraction] = useState(true);
  const [allowedAssetCodes, setAllowedAssetCodes] = useState('USDC');
  const [allowedCurrencies, setAllowedCurrencies] = useState('USD');

  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const policyQuery = useQuery({
    queryKey: ['policy', activeWorkspace?.id],
    queryFn: () => api.policies.get(),
    enabled: Boolean(activeWorkspace),
  });

  useEffect(() => {
    const p = policyQuery.data;
    if (!p) return;
    setMaxSinglePaymentLimit(p.maxSinglePaymentLimit);
    setRequireApprovalAbove(p.requireApprovalAbove);
    setAutoApproveLimit(p.autoApproveLimit);
    setMinApprovers(String(p.minApprovers));
    setAllowSelfApproval(p.allowSelfApproval);
    setRequireApprovedVendor(p.requireApprovedVendor);
    setRequireCompleteExtraction(p.requireCompleteExtraction);
    setAllowedAssetCodes(p.allowedAssetCodes ? p.allowedAssetCodes.join(', ') : '');
    setAllowedCurrencies(p.allowedCurrencies ? p.allowedCurrencies.join(', ') : '');
  }, [policyQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const assets = allowedAssetCodes
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const currencies = allowedCurrencies
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

      return api.policies.update({
        maxSinglePaymentLimit: maxSinglePaymentLimit.trim(),
        requireApprovalAbove: requireApprovalAbove.trim(),
        autoApproveLimit: autoApproveLimit.trim() || '0',
        minApprovers: Number.parseInt(minApprovers, 10) || 1,
        allowSelfApproval,
        requireApprovedVendor,
        requireCompleteExtraction,
        allowedAssetCodes: assets.length > 0 ? assets : null,
        allowedCurrencies: currencies.length > 0 ? currencies : null,
      });
    },
    onSuccess: async (updated) => {
      setError(null);
      setNotice(`Policy updated to version v${updated.version}. Earlier pending evaluations are now flagged stale.`);
      await queryClient.invalidateQueries({ queryKey: ['policy'] });
      await queryClient.invalidateQueries({ queryKey: ['invoice-evaluation'] });
    },
    onError: (err) => {
      setNotice(null);
      setError(err);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!isValidPositiveDecimal(maxSinglePaymentLimit)) {
      setError(new Error('Max single payment limit must be a positive decimal string (<= 7 decimals).'));
      return;
    }
    if (!isValidNonNegativeDecimal(requireApprovalAbove)) {
      setError(new Error('Require approval above must be a non-negative decimal string.'));
      return;
    }
    if (!isValidNonNegativeDecimal(autoApproveLimit)) {
      setError(new Error('Auto-approve limit must be a non-negative decimal string.'));
      return;
    }

    const maxUnits = parseDecimalToBaseUnits(maxSinglePaymentLimit) ?? 0n;
    const reqUnits = parseDecimalToBaseUnits(requireApprovalAbove) ?? 0n;
    const autoUnits = parseDecimalToBaseUnits(autoApproveLimit) ?? 0n;
    if (autoUnits > reqUnits) {
      setError(new Error('autoApproveLimit cannot exceed requireApprovalAbove.'));
      return;
    }
    if (reqUnits > maxUnits) {
      setError(new Error('requireApprovalAbove cannot exceed maxSinglePaymentLimit.'));
      return;
    }

    saveMutation.mutate();
  };

  if (policyQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <CardSkeleton height="h-20" />
        <CardSkeleton height="h-80" />
      </div>
    );
  }

  const policy = policyQuery.data;
  const zeroLimitWarning = policy && (parseDecimalToBaseUnits(policy.maxSinglePaymentLimit) ?? 0n) === 0n;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[19px] font-semibold tracking-tight text-ink">
              Compliance &amp; Policies
            </h1>
            {policy && <Badge tone="slate" mono>v{policy.version}</Badge>}
          </div>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Deterministic workspace spending guardrails enforced server-side before approval and
            Stellar XDR preparation.
          </p>
        </div>
        {policy && (
          <div className="font-mono text-[11px] text-ink-dim">
            Updated {formatDateTimeUtc(policy.updatedAt)}
          </div>
        )}
      </div>

      {policyQuery.isError && (
        <ErrorBanner error={policyQuery.error} onRetry={() => void policyQuery.refetch()} />
      )}

      {zeroLimitWarning && (
        <div className="rounded-card border border-[#D99B26]/30 bg-[#D99B26]/10 px-4 py-3 text-[13px] text-[#E8B44B]">
          Default policy has <span className="font-mono">maxSinglePaymentLimit: 0</span>, which
          blocks all payments until an ADMIN configures positive workspace limits.
        </div>
      )}

      {error !== null && <ErrorBanner error={error} />}
      {notice && (
        <div className="rounded-card border border-[#4D9E6E]/30 bg-[#4D9E6E]/10 px-4 py-3 text-[13px] text-[#6EBE8E]">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="card divide-y divide-border overflow-hidden">
        <div className="flex items-center justify-between bg-surface-sunken px-5 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
            <ShieldCheck className="h-4 w-4 text-sage" strokeWidth={1.6} />
            Spending Thresholds (Exact Decimal Strings)
          </div>
          {!isAdmin && (
            <Badge tone="neutral">Read-only ({activeWorkspace?.role})</Badge>
          )}
        </div>

        <div className="p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="pol-max" className="label-xs mb-1.5 block">
              Max Single Payment
            </label>
            <input
              id="pol-max"
              type="text"
              inputMode="decimal"
              disabled={!isAdmin}
              value={maxSinglePaymentLimit}
              onChange={(e) => setMaxSinglePaymentLimit(e.target.value)}
              placeholder="e.g., 50000.00"
              className="input-base font-mono tabular"
            />
          </div>
          <div>
            <label htmlFor="pol-req" className="label-xs mb-1.5 block">
              Require Approval Above
            </label>
            <input
              id="pol-req"
              type="text"
              inputMode="decimal"
              disabled={!isAdmin}
              value={requireApprovalAbove}
              onChange={(e) => setRequireApprovalAbove(e.target.value)}
              placeholder="e.g., 1000.00"
              className="input-base font-mono tabular"
            />
          </div>
          <div>
            <label htmlFor="pol-auto" className="label-xs mb-1.5 block">
              Auto-Approve Limit
            </label>
            <input
              id="pol-auto"
              type="text"
              inputMode="decimal"
              disabled={!isAdmin}
              value={autoApproveLimit}
              onChange={(e) => setAutoApproveLimit(e.target.value)}
              placeholder="0"
              className="input-base font-mono tabular"
            />
          </div>
          <div>
            <label htmlFor="pol-min-approvers" className="label-xs mb-1.5 block">
              Min Approvers
            </label>
            <input
              id="pol-min-approvers"
              type="number"
              min={1}
              max={10}
              disabled={!isAdmin}
              value={minApprovers}
              onChange={(e) => setMinApprovers(e.target.value)}
              className="input-base font-mono tabular"
            />
          </div>
        </div>

        <div className="p-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pol-assets" className="label-xs mb-1.5 block">
              Allowed Asset Codes <span className="normal-case text-ink-dim">(comma-separated)</span>
            </label>
            <input
              id="pol-assets"
              type="text"
              disabled={!isAdmin}
              value={allowedAssetCodes}
              onChange={(e) => setAllowedAssetCodes(e.target.value)}
              placeholder="USDC"
              className="input-base font-mono"
            />
          </div>
          <div>
            <label htmlFor="pol-currencies" className="label-xs mb-1.5 block">
              Allowed Currencies <span className="normal-case text-ink-dim">(comma-separated)</span>
            </label>
            <input
              id="pol-currencies"
              type="text"
              disabled={!isAdmin}
              value={allowedCurrencies}
              onChange={(e) => setAllowedCurrencies(e.target.value)}
              placeholder="USD"
              className="input-base font-mono"
            />
          </div>
        </div>

        <div className="p-5 space-y-3">
          <div className="label-xs">Control Flags</div>
          {[
            {
              checked: requireApprovedVendor,
              onChange: setRequireApprovedVendor,
              title: 'Require Approved Vendor',
              desc: 'Blocks invoices whose destination vendor is not explicitly approved by an ADMIN.',
            },
            {
              checked: requireCompleteExtraction,
              onChange: setRequireCompleteExtraction,
              title: 'Require Complete Extraction',
              desc: 'Flags invoices with low-confidence or incomplete AI extractions for human correction.',
            },
            {
              checked: allowSelfApproval,
              onChange: setAllowSelfApproval,
              title: 'Allow Self-Approval',
              desc: 'When disabled (recommended), the invoice requester cannot approve their own request.',
            },
          ].map((flag) => (
            <label
              key={flag.title}
              className={`flex items-start gap-3 rounded-control border border-border bg-canvas px-4 py-3 ${
                isAdmin ? 'cursor-pointer' : 'opacity-75'
              }`}
            >
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={flag.checked}
                onChange={(e) => flag.onChange(e.target.checked)}
                className="mt-0.5 accent-[#D95D39]"
              />
              <div>
                <div className="text-[13px] font-medium text-ink">{flag.title}</div>
                <div className="text-[12px] text-ink-muted">{flag.desc}</div>
              </div>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between bg-surface-sunken px-5 py-3.5">
          <span className="text-[12px] text-ink-muted">
            Saving increments policy version and records an immutable audit event.
          </span>
          <button
            type="submit"
            disabled={!isAdmin || saveMutation.isPending}
            className="btn-primary"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.6} />
            {saveMutation.isPending ? 'Saving Policy…' : 'Save Policy Rules'}
          </button>
        </div>
      </form>
    </div>
  );
}
