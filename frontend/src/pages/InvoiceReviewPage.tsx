import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  RefreshCw,
  Rocket,
  Save,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  XCircle,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { CopyButton } from '../components/CopyButton';
import { CardSkeleton, ErrorBanner } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { api, createIdempotencyKey } from '../lib/api';
import {
  extractGstinFromText,
  formatBytes,
  formatDateInputValue,
  formatDateShort,
  formatDateTimeUtc,
  isStellarPublicKey,
  mergeGstinIntoDescription,
  truncateKey,
} from '../lib/format';
import { connectFreighterWallet } from '../lib/freighter';
import { formatAmountDisplay, isValidPositiveDecimal } from '../lib/money';
import {
  canApproveInvoices,
  canEditInvoices,
  canExecutePayments,
  EDITABLE_INVOICE_STATUSES,
  INVOICE_STATUS_META,
  POLICY_DECISION_META,
} from '../lib/status';
import type {
  ExtractedFields,
  ExtractionConfidence,
  InvoiceLineItem,
  StellarAccountCheckResponse,
} from '../types/api';

function ConfidenceBar({ value }: { value: number | undefined }) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const pct = Math.max(0, Math.min(100, Math.round(value * 1000) / 10));
  const barColor = pct >= 85 ? 'bg-sage' : pct >= 70 ? 'bg-ochre' : 'bg-crimson';
  const textColor = pct >= 85 ? 'text-[#6EBE8E]' : pct >= 70 ? 'text-[#E8B44B]' : 'text-[#EA7272]';
  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="h-[3px] w-10 overflow-hidden rounded-full bg-border">
        <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`font-mono text-[10.5px] tabular ${textColor}`}>{pct}%</span>
    </div>
  );
}

export function InvoiceReviewPage() {
  const { id } = useParams<{ id: string }>();
  const invoiceId = id ?? '';
  const { user, activeWorkspace } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const role = activeWorkspace?.role ?? null;
  const canEditRole = canEditInvoices(role);
  const canApproveRole = canApproveInvoices(role);
  const canPayRole = canExecutePayments(role);

  // Editable form fields
  const [vendorId, setVendorId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [assetCode, setAssetCode] = useState('USDC');
  const [gstin, setGstin] = useState('');
  const [destinationWallet, setDestinationWallet] = useState('');
  const [description, setDescription] = useState('');
  const [dirty, setDirty] = useState(false);

  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [docMime, setDocMime] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [docZoom, setDocZoom] = useState<100 | 125 | 150>(100);

  const [actionError, setActionError] = useState<unknown>(() => {
    const state = location.state as { extractErrorMessage?: string } | null;
    if (state?.extractErrorMessage) {
      return new Error(`Document uploaded, but AI extraction failed: ${state.extractErrorMessage}`);
    }
    if (searchParams.get('extractError') === '1') {
      return new Error(
        'Document uploaded, but automatic AI extraction failed. Retry extraction or fill fields manually.',
      );
    }
    return null;
  });
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Prepare XDR modal state
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [sourceWallet, setSourceWallet] = useState('');
  const [prepareIdempotencyKey, setPrepareIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey('pay-prepare'),
  );
  const [accountCheck, setAccountCheck] = useState<StellarAccountCheckResponse | null>(null);
  const [payModalError, setPayModalError] = useState<unknown>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);

  const stellarConfigQuery = useQuery({
    queryKey: ['stellar-config'],
    queryFn: () => api.stellar.config(),
    staleTime: 5 * 60_000,
  });

  const invoiceQuery = useQuery({
    queryKey: ['invoice', activeWorkspace?.id, invoiceId],
    queryFn: () => api.invoices.get(invoiceId),
    enabled: Boolean(activeWorkspace && invoiceId),
  });

  const vendorsQuery = useQuery({
    queryKey: ['vendors', activeWorkspace?.id],
    queryFn: () => api.vendors.list(),
    enabled: Boolean(activeWorkspace),
  });

  const extractionsQuery = useQuery({
    queryKey: ['invoice-extractions', activeWorkspace?.id, invoiceId],
    queryFn: () => api.invoices.extractions(invoiceId),
    enabled: Boolean(activeWorkspace && invoiceId),
  });

  const evaluationQuery = useQuery({
    queryKey: ['invoice-evaluation', activeWorkspace?.id, invoiceId],
    queryFn: () => api.invoices.evaluation(invoiceId),
    enabled: Boolean(activeWorkspace && invoiceId),
    retry: false,
  });

  const approvalsQuery = useQuery({
    queryKey: ['approvals', 'invoice', activeWorkspace?.id, invoiceId],
    queryFn: () => api.approvals.history({ invoiceId }),
    enabled: Boolean(activeWorkspace && invoiceId),
  });

  const paymentsQuery = useQuery({
    queryKey: ['payments', 'invoice', activeWorkspace?.id, invoiceId],
    queryFn: () => api.payments.list({ invoiceId }),
    enabled: Boolean(activeWorkspace && invoiceId),
  });

  const invoice = invoiceQuery.data ?? null;

  // Hydrate form from backend invoice record
  useEffect(() => {
    if (!invoice) return;
    setVendorId(invoice.vendorId ?? '');
    setVendorName(invoice.vendorName ?? '');
    setInvoiceNumber(invoice.invoiceNumber ?? '');
    setInvoiceDate(formatDateInputValue(invoice.invoiceDate));
    setDueDate(formatDateInputValue(invoice.dueDate));
    setAmount(invoice.amount ?? '');
    setCurrency(invoice.currency || 'USD');
    setAssetCode(invoice.assetCode || 'USDC');
    setDestinationWallet(invoice.destinationWallet ?? '');
    setDescription(invoice.description ?? '');
    setGstin(extractGstinFromText(invoice.description) ?? '');
    setDirty(false);
  }, [invoice]);

  // Fetch private document securely via auth headers
  useEffect(() => {
    if (!invoice?.hasDocument) {
      setDocUrl(null);
      setDocMime(null);
      setDocError(null);
      return;
    }

    let revoked = false;
    let objectUrl: string | null = null;

    setDocError(null);
    void api.invoices
      .fetchDocument(invoice.id)
      .then(({ blob, contentType }) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setDocUrl(objectUrl);
        setDocMime(contentType);
      })
      .catch((err) => {
        if (revoked) return;
        setDocError(err instanceof Error ? err.message : 'Unable to preview invoice document.');
      });

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [invoice?.id, invoice?.hasDocument, invoice?.fileOriginalName, invoice?.updatedAt]);

  const latestExtraction = extractionsQuery.data?.[0] ?? null;
  const extractedFields = (latestExtraction?.extractedData ?? {}) as ExtractedFields;
  const confidence = (latestExtraction?.confidenceData ?? {}) as ExtractionConfidence;
  const extractionWarnings = Array.isArray(latestExtraction?.warnings)
    ? latestExtraction.warnings.filter((w): w is string => typeof w === 'string')
    : [];

  const lineItems: InvoiceLineItem[] = useMemo(() => {
    if (Array.isArray(invoice?.lineItems) && invoice.lineItems.length > 0) {
      return invoice.lineItems as InvoiceLineItem[];
    }
    if (Array.isArray(extractedFields.line_items) && extractedFields.line_items.length > 0) {
      return extractedFields.line_items;
    }
    return [];
  }, [invoice?.lineItems, extractedFields.line_items]);

  const pendingApproval = useMemo(
    () => (approvalsQuery.data ?? []).find((a) => a.status === 'PENDING') ?? null,
    [approvalsQuery.data],
  );

  const latestPayment = useMemo(() => {
    const list = paymentsQuery.data ?? [];
    return list[0] ?? null;
  }, [paymentsQuery.data]);

  const isEditable = invoice ? EDITABLE_INVOICE_STATUSES.has(invoice.status) : false;
  const fieldsDisabled = !isEditable || !canEditRole;

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['invoice', activeWorkspace?.id, invoiceId] }),
      queryClient.invalidateQueries({ queryKey: ['invoice-extractions', activeWorkspace?.id, invoiceId] }),
      queryClient.invalidateQueries({ queryKey: ['invoice-evaluation', activeWorkspace?.id, invoiceId] }),
      queryClient.invalidateQueries({ queryKey: ['approvals'] }),
      queryClient.invalidateQueries({ queryKey: ['payments'] }),
      queryClient.invalidateQueries({ queryKey: ['invoices'] }),
    ]);
  };

  const extractMutation = useMutation({
    mutationFn: (force: boolean) => api.invoices.extract(invoiceId, { force }),
    onSuccess: async () => {
      setActionError(null);
      setActionNotice('AI extraction finished. Verify every proposed field before approving.');
      await invalidateAll();
    },
    onError: async (err) => {
      setActionError(err);
      await queryClient.invalidateQueries({ queryKey: ['invoice-extractions', activeWorkspace?.id, invoiceId] });
    },
  });

  const saveAndEvaluateMutation = useMutation({
    mutationFn: async () => {
      if (amount.trim() && !isValidPositiveDecimal(amount.trim())) {
        throw new Error('Amount must be a positive decimal string with at most 7 decimal places.');
      }
      if (destinationWallet.trim() && !isStellarPublicKey(destinationWallet.trim())) {
        throw new Error('Destination wallet must be a valid 56-character Stellar G… public key.');
      }
      const mergedDesc = mergeGstinIntoDescription(description, gstin);
      await api.invoices.update(invoiceId, {
        vendorId: vendorId || null,
        vendorName: vendorName.trim() || null,
        invoiceNumber: invoiceNumber.trim() || null,
        invoiceDate: invoiceDate || null,
        dueDate: dueDate || null,
        amount: amount.trim() || null,
        currency: currency.trim().toUpperCase() || 'USD',
        assetCode: assetCode.trim().toUpperCase() || 'USDC',
        destinationWallet: destinationWallet.trim() || null,
        description: mergedDesc || null,
      });
      await api.invoices.evaluate(invoiceId);
    },
    onSuccess: async () => {
      setActionError(null);
      setActionNotice('Corrections saved and policy rules re-evaluated.');
      setDirty(false);
      await invalidateAll();
    },
    onError: (err) => setActionError(err),
  });

  const evaluateOnlyMutation = useMutation({
    mutationFn: () => api.invoices.evaluate(invoiceId),
    onSuccess: async () => {
      setActionError(null);
      setActionNotice('Policy check completed.');
      await invalidateAll();
    },
    onError: (err) => setActionError(err),
  });

  const submitForApprovalMutation = useMutation({
    mutationFn: async () => {
      if (dirty) {
        const mergedDesc = mergeGstinIntoDescription(description, gstin);
        await api.invoices.update(invoiceId, {
          vendorId: vendorId || null,
          vendorName: vendorName.trim() || null,
          invoiceNumber: invoiceNumber.trim() || null,
          invoiceDate: invoiceDate || null,
          dueDate: dueDate || null,
          amount: amount.trim() || null,
          currency: currency.trim().toUpperCase() || 'USD',
          assetCode: assetCode.trim().toUpperCase() || 'USDC',
          destinationWallet: destinationWallet.trim() || null,
          description: mergedDesc || null,
        });
      }
      return api.invoices.submitForApproval(invoiceId);
    },
    onSuccess: async () => {
      setActionError(null);
      setActionNotice('Invoice submitted for human approval.');
      setDirty(false);
      await invalidateAll();
    },
    onError: (err) => setActionError(err),
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!pendingApproval) throw new Error('No pending approval request found.');
      return api.approvals.approve(pendingApproval.id);
    },
    onSuccess: async () => {
      setActionError(null);
      await invalidateAll();
      if (canPayRole) {
        setPayModalError(null);
        setAccountCheck(null);
        setPrepareIdempotencyKey(createIdempotencyKey('pay-prepare'));
        setPayModalOpen(true);
        setActionNotice('Approval recorded. Check accounts and prepare unsigned Stellar XDR.');
      } else {
        setActionNotice('Approval recorded. Awaiting payment preparation by an authorized user.');
      }
    },
    onError: (err) => setActionError(err),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      if (!pendingApproval) throw new Error('No pending approval request found.');
      return api.approvals.reject(pendingApproval.id, rejectReason.trim());
    },
    onSuccess: async () => {
      setRejectOpen(false);
      setRejectReason('');
      setActionError(null);
      setActionNotice('Invoice approval rejected and logged in audit trail.');
      await invalidateAll();
    },
    onError: (err) => setActionError(err),
  });

  const checkAccountsMutation = useMutation({
    mutationFn: () =>
      api.stellar.checkAccounts({
        sourceWallet: sourceWallet.trim(),
        ...(invoice?.destinationWallet ? { destinationWallet: invoice.destinationWallet } : {}),
        ...(invoice?.amount ? { amount: invoice.amount } : {}),
      }),
    onSuccess: (res) => {
      setAccountCheck(res);
      setPayModalError(null);
    },
    onError: (err) => setPayModalError(err),
  });

  const preparePaymentMutation = useMutation({
    mutationFn: () =>
      api.payments.prepare(invoiceId, sourceWallet.trim(), prepareIdempotencyKey),
    onSuccess: async (res) => {
      setPayModalOpen(false);
      setPrepareIdempotencyKey(createIdempotencyKey('pay-prepare'));
      await invalidateAll();
      navigate(`/payments/${res.payment.id}`);
    },
    onError: (err) => setPayModalError(err),
  });

  const handleConnectWalletForPay = async () => {
    setConnectingWallet(true);
    setPayModalError(null);
    try {
      const state = await connectFreighterWallet(stellarConfigQuery.data?.networkPassphrase);
      if (state.address) {
        setSourceWallet(state.address);
        setAccountCheck(null);
        setPrepareIdempotencyKey(createIdempotencyKey('pay-prepare'));
      }
      if (state.error) {
        setPayModalError(new Error(state.error));
      }
    } finally {
      setConnectingWallet(false);
    }
  };

  const handleDownloadDocument = async () => {
    if (!invoice?.hasDocument) return;
    try {
      const { blob, filename } = await api.invoices.fetchDocument(invoice.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || invoice.fileOriginalName || `invoice-${invoice.id.slice(0, 8)}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err);
    }
  };

  if (invoiceQuery.isLoading) {
    return (
      <div className="p-5 grid gap-4 lg:grid-cols-2">
        <CardSkeleton height="h-[520px]" />
        <CardSkeleton height="h-[520px]" />
      </div>
    );
  }

  if (invoiceQuery.isError || !invoice) {
    return (
      <div className="p-5 space-y-3">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Back to Queue
        </Link>
        <ErrorBanner
          error={invoiceQuery.error ?? new Error('Invoice not found.')}
          onRetry={() => void invoiceQuery.refetch()}
        />
      </div>
    );
  }

  const evaluation = evaluationQuery.data ?? null;
  const explanations = Array.isArray(evaluation?.explanations) ? evaluation.explanations : [];
  const failCount = explanations.filter((e) => e.outcome === 'FAIL').length;
  const warnCount = explanations.filter((e) => e.outcome === 'APPROVAL_REQUIRED').length;
  const statusMeta = INVOICE_STATUS_META[invoice.status];
  const isSelfApprovalRisk =
    Boolean(pendingApproval) && user?.id === pendingApproval?.requestedBy;
  const overallConfidencePct =
    typeof confidence.overall === 'number'
      ? Math.round(confidence.overall * 1000) / 10
      : null;

  const approveDisabledReason =
    !canApproveRole
      ? `Role '${role}' cannot approve invoices.`
      : evaluation?.isStale
        ? 'Policy changed since evaluation. Re-run policy check first.'
        : evaluation?.decision === 'BLOCKED'
          ? 'Invoice is blocked by deterministic policy rules.'
          : null;

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      {/* Sub-header status bar matching Reference Image 2 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-sunken px-5 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-[12px] text-ink-muted hover:text-ink shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Queue
          </Link>
          <span className="text-ink-dim">/</span>
          <span className="font-mono text-[13px] font-medium text-ink truncate">
            {invoice.invoiceNumber ?? `#${invoice.id.slice(0, 8)}`}
          </span>
          <Badge tone={statusMeta.tone} dot>
            {statusMeta.label}
          </Badge>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {invoice.hasDocument && canEditRole && isEditable && (
            <button
              type="button"
              onClick={() => extractMutation.mutate(Boolean(latestExtraction))}
              disabled={extractMutation.isPending}
              className="btn-secondary py-1 px-2.5 text-xs"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${extractMutation.isPending ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
              />
              {extractMutation.isPending
                ? 'Extracting…'
                : latestExtraction
                  ? 'Re-run Extraction'
                  : 'Run AI Extraction'}
            </button>
          )}
          {latestPayment && (
            <Link
              to={`/payments/${latestPayment.id}`}
              className="btn-secondary py-1 px-2.5 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
              View Payment
            </Link>
          )}
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {(actionError !== null || actionNotice) && (
        <div className="px-5 pt-3 space-y-2">
          {actionError !== null && <ErrorBanner error={actionError} />}
          {actionNotice && (
            <div className="flex items-center justify-between rounded-card border border-[#4D9E6E]/25 bg-[#4D9E6E]/10 px-3.5 py-2 text-[12.5px] text-[#6EBE8E]">
              <span>{actionNotice}</span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                className="text-ink-muted hover:text-ink text-xs"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {/* Split-Screen Workspace */}
      <div className="grid flex-1 divide-y divide-border lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
        {/* LEFT PANE: Original Document Preview / Structured Summary */}
        <section className="flex flex-col bg-canvas p-5 min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="label-xs">Original Document</div>
              <div className="truncate font-mono text-[11.5px] text-ink-muted">
                {invoice.fileOriginalName
                  ? `${invoice.fileOriginalName} (${formatBytes(invoice.fileSizeBytes)})`
                  : 'Manual entry — no attachment uploaded'}
              </div>
            </div>

            {invoice.hasDocument && (
              <div className="flex items-center gap-1.5">
                <div className="flex items-center rounded-control border border-border bg-surface p-0.5 font-mono text-[11px]">
                  {([100, 125, 150] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setDocZoom(z)}
                      className={`rounded px-1.5 py-0.5 transition-colors duration-fast ${
                        docZoom === z ? 'bg-surface-raised text-ink' : 'text-ink-dim hover:text-ink'
                      }`}
                    >
                      {z}%
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadDocument()}
                  aria-label="Download original invoice document"
                  className="btn-secondary p-1.5"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>

          {/* Document Canvas */}
          <div className="card flex-1 overflow-auto bg-surface p-4 min-h-[420px]">
            {invoice.hasDocument ? (
              docError ? (
                <ErrorBanner error={new Error(docError)} title="Document preview unavailable" />
              ) : !docUrl ? (
                <div className="flex h-full items-center justify-center text-[13px] text-ink-muted">
                  Loading private document preview…
                </div>
              ) : docMime?.includes('pdf') ? (
                <iframe
                  src={docUrl}
                  title="Uploaded invoice PDF"
                  className="h-[540px] w-full rounded-control border border-border bg-canvas"
                  style={{ transform: docZoom === 100 ? undefined : `scale(${docZoom / 100})`, transformOrigin: 'top left' }}
                />
              ) : (
                <div className="overflow-auto">
                  <img
                    src={docUrl}
                    alt={invoice.fileOriginalName || 'Uploaded invoice'}
                    className="mx-auto rounded-control border border-border"
                    style={{ width: `${docZoom}%`, maxWidth: 'none' }}
                  />
                </div>
              )
            ) : (
              /* Structured datasheet summary with dashed highlight boxes matching Reference Image 2 */
              <div className="space-y-5 p-2">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="relative rounded-control border border-dashed border-terracotta/70 bg-terracotta/8 px-3.5 py-2.5 max-w-sm">
                    <span className="absolute -top-2.5 left-2 bg-surface px-1 font-mono text-[9.5px] uppercase tracking-wider text-[#E97D5E]">
                      Vendor Name
                    </span>
                    <div className="text-[14px] font-semibold text-ink uppercase">
                      {vendorName || 'Unassigned Vendor'}
                    </div>
                    {gstin && (
                      <div className="mt-1 font-mono text-[11px] text-ink-muted">
                        GSTIN: {gstin}
                      </div>
                    )}
                  </div>

                  <div className="relative rounded-control border border-dashed border-terracotta/70 bg-terracotta/8 px-3.5 py-2 text-right">
                    <span className="absolute -top-2.5 right-2 bg-surface px-1 font-mono text-[9.5px] uppercase tracking-wider text-[#E97D5E]">
                      Total Amount
                    </span>
                    <div className="font-mono text-[17px] font-semibold text-ink tabular">
                      {amount ? `${formatAmountDisplay(amount)} ${assetCode}` : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative rounded-control border border-dashed border-[#5C7CFA]/70 bg-[#5C7CFA]/8 px-3 py-1.5">
                    <span className="absolute -top-2.5 left-2 bg-surface px-1 font-mono text-[9.5px] uppercase tracking-wider text-[#89A0FC]">
                      Invoice No.
                    </span>
                    <span className="font-mono text-[13.5px] font-medium text-ink">
                      {invoiceNumber || 'Not set'}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] text-ink-muted">
                    Date: {formatDateShort(invoiceDate || invoice.invoiceDate)} · Due:{' '}
                    {formatDateShort(dueDate || invoice.dueDate)}
                  </div>
                </div>

                <div className="overflow-hidden rounded-control border border-border">
                  <table className="w-full text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-border bg-surface-sunken">
                        <th className="label-xs px-3 py-2">Line Items</th>
                        <th className="label-xs px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {lineItems.length > 0 ? (
                        lineItems.map((item, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2.5 text-ink">{item.description}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-ink tabular">
                              {item.line_total ? `${formatAmountDisplay(item.line_total)} ${assetCode}` : '—'}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td className="px-3 py-3 text-ink-muted">
                            {invoice.description || 'Single-line manual invoice entry'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-ink tabular">
                            {amount ? `${formatAmountDisplay(amount)} ${assetCode}` : '—'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="relative inline-flex max-w-full items-center gap-2 rounded-control border border-dashed border-[#5C7CFA]/70 bg-[#5C7CFA]/8 px-3 py-2">
                  <span className="absolute -top-2.5 left-2 bg-surface px-1 font-mono text-[9.5px] uppercase tracking-wider text-[#89A0FC]">
                    Stellar Network Destination
                  </span>
                  <span className="truncate font-mono text-[12px] text-ink">
                    {destinationWallet || 'Not provided'}
                  </span>
                  <CopyButton value={destinationWallet} label="Copy destination wallet" />
                </div>
              </div>
            )}
          </div>

          {/* Latest Extraction Meta Strip */}
          {latestExtraction && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface-sunken px-3 py-2 font-mono text-[11px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <FileSearch className="h-3.5 w-3.5" strokeWidth={1.5} />
                Provider: <span className="text-ink">{latestExtraction.provider}</span>
                {latestExtraction.extractionMethod && ` (${latestExtraction.extractionMethod})`}
              </span>
              <span>
                Status: <span className="text-ink">{latestExtraction.extractionStatus}</span>
                {latestExtraction.latencyMs !== null && ` · ${latestExtraction.latencyMs}ms`}
              </span>
            </div>
          )}
        </section>

        {/* RIGHT PANE: AI-Proposed Field Verification + Deterministic Policy Validation */}
        <section className="flex flex-col bg-surface-sunken p-5 min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-[14.5px] font-semibold uppercase tracking-wide text-ink">
                AI-Proposed Fields (Human Verification Required)
              </h1>
              <p className="mt-0.5 text-[12px] text-ink-muted">
                AI output is untrusted proposal data. Review and verify every field before policy
                evaluation and human approval.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {overallConfidencePct !== null && (
                <Badge tone={overallConfidencePct >= 75 ? 'sage' : 'ochre'} mono>
                  {overallConfidencePct}% Confidence
                </Badge>
              )}
              <Badge tone={failCount > 0 ? 'crimson' : 'neutral'} mono>
                {failCount} Flagged Error{failCount === 1 ? '' : 's'}
              </Badge>
            </div>
          </div>

          {/* Extraction Failure / Low Confidence Warning */}
          {latestExtraction?.extractionStatus === 'FAILED' && (
            <div className="mb-4 rounded-card border border-[#D64545]/35 bg-[#D64545]/10 px-3.5 py-3 text-[12.5px] text-[#F0B4B4]">
              <div className="flex items-center gap-2 font-medium text-ink">
                <AlertTriangle className="h-4 w-4 text-[#EA7272]" strokeWidth={1.6} />
                AI extraction failed — manual verification required
              </div>
              <p className="mt-1 text-[12px]">
                {latestExtraction.errorMessage ||
                  'Upstream extraction service did not return usable fields. No trusted payment fields were overwritten. Enter verified values below manually.'}
              </p>
            </div>
          )}

          {(latestExtraction?.extractionStatus === 'NEEDS_CORRECTION' || extractionWarnings.length > 0) &&
            latestExtraction?.extractionStatus !== 'FAILED' && (
              <div className="mb-4 rounded-card border border-[#D99B26]/35 bg-[#D99B26]/10 px-3.5 py-3 text-[12.5px] text-[#E8B44B]">
                <div className="flex items-center gap-2 font-medium text-ink">
                  <AlertTriangle className="h-4 w-4 text-[#E8B44B]" strokeWidth={1.6} />
                  Low confidence or extraction warnings flagged
                </div>
                {extractionWarnings.length > 0 ? (
                  <ul className="mt-1 list-disc pl-5 text-[12px] space-y-0.5">
                    {extractionWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[12px]">
                    Double-check vendor name, amount, and Stellar destination address before saving.
                  </p>
                )}
              </div>
            )}

          {/* Editable Verification Form */}
          <div className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-vendor-name" className="label-xs">
                    Vendor Name
                  </label>
                  <div className="flex items-center gap-2">
                    {invoice.vendor?.isApproved && (
                      <span className="font-mono text-[10.5px] text-[#6EBE8E]">Whitelisted</span>
                    )}
                    <ConfidenceBar value={confidence.vendor_name} />
                  </div>
                </div>
                <input
                  id="rev-vendor-name"
                  type="text"
                  disabled={fieldsDisabled}
                  value={vendorName}
                  onChange={(e) => {
                    setVendorName(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="e.g., Kaveri Cloud Systems Pvt Ltd"
                  className="input-base"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-inv-num" className="label-xs">
                    Invoice Number
                  </label>
                  <ConfidenceBar value={confidence.invoice_number} />
                </div>
                <input
                  id="rev-inv-num"
                  type="text"
                  disabled={fieldsDisabled}
                  value={invoiceNumber}
                  onChange={(e) => {
                    setInvoiceNumber(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="e.g., INV-2026-0842"
                  className="input-base font-mono"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-vendor-link" className="label-xs">
                    Matched Vendor Record
                  </label>
                </div>
                <select
                  id="rev-vendor-link"
                  disabled={fieldsDisabled}
                  value={vendorId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setVendorId(nextId);
                    const matched = (vendorsQuery.data ?? []).find((v) => v.id === nextId);
                    if (matched) {
                      setVendorName(matched.name);
                      setDestinationWallet(matched.walletAddress);
                    }
                    setDirty(true);
                  }}
                  className="input-base"
                >
                  <option value="">Not linked to vendor registry</option>
                  {(vendorsQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.isApproved ? '· Approved' : '· Unapproved'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-gstin" className="label-xs">
                    Tax ID / GSTIN
                  </label>
                  <span className="font-mono text-[10px] text-ink-dim">Notes metadata</span>
                </div>
                <input
                  id="rev-gstin"
                  type="text"
                  disabled={fieldsDisabled}
                  value={gstin}
                  onChange={(e) => {
                    setGstin(e.target.value.toUpperCase());
                    setDirty(true);
                  }}
                  placeholder="e.g., 29AAFCS8291M1Z5"
                  className="input-base font-mono"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-inv-date" className="label-xs">
                    Invoice Date
                  </label>
                  <ConfidenceBar value={confidence.invoice_date} />
                </div>
                <input
                  id="rev-inv-date"
                  type="date"
                  disabled={fieldsDisabled}
                  value={invoiceDate}
                  onChange={(e) => {
                    setInvoiceDate(e.target.value);
                    setDirty(true);
                  }}
                  className="input-base font-mono"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-due-date" className="label-xs">
                    Due Date
                  </label>
                  <ConfidenceBar value={confidence.due_date} />
                </div>
                <input
                  id="rev-due-date"
                  type="date"
                  disabled={fieldsDisabled}
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    setDirty(true);
                  }}
                  className="input-base font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-amount" className="label-xs">
                    Total Amount / Currency / Asset
                  </label>
                  <ConfidenceBar value={confidence.total_amount} />
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_5rem] gap-2">
                  <input
                    id="rev-amount"
                    name="amount"
                    type="text"
                    inputMode="decimal"
                    disabled={fieldsDisabled}
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="e.g., 42850.00"
                    className="input-base font-mono tabular min-w-0"
                  />
                  <input
                    id="rev-currency"
                    name="currency"
                    type="text"
                    aria-label="Invoice currency"
                    disabled={fieldsDisabled}
                    value={currency}
                    onChange={(e) => {
                      setCurrency(e.target.value.toUpperCase());
                      setDirty(true);
                    }}
                    placeholder="USD"
                    className="input-base font-mono text-center"
                  />
                  <input
                    id="rev-asset-code"
                    name="assetCode"
                    type="text"
                    aria-label="Asset code"
                    disabled={fieldsDisabled}
                    value={assetCode}
                    onChange={(e) => {
                      setAssetCode(e.target.value.toUpperCase());
                      setDirty(true);
                    }}
                    className="input-base font-mono text-center"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="rev-wallet" className="label-xs">
                    Stellar Destination Address
                  </label>
                  <ConfidenceBar value={confidence.destination_wallet} />
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="rev-wallet"
                    type="text"
                    disabled={fieldsDisabled}
                    value={destinationWallet}
                    onChange={(e) => {
                      setDestinationWallet(e.target.value.trim());
                      setDirty(true);
                    }}
                    placeholder="G… (56-char Testnet key)"
                    className="input-base font-mono text-[12px]"
                  />
                  <CopyButton value={destinationWallet} label="Copy destination address" />
                </div>
              </div>
            </div>

            {/* Deterministic Policy Validation Panel */}
            <div className="card p-4 bg-canvas">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-ink-muted" strokeWidth={1.6} />
                  <h2 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink">
                    Deterministic Policy Validation
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {evaluation && (
                    <Badge tone={POLICY_DECISION_META[evaluation.decision].tone}>
                      {POLICY_DECISION_META[evaluation.decision].label}
                    </Badge>
                  )}
                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => evaluateOnlyMutation.mutate()}
                      disabled={evaluateOnlyMutation.isPending}
                      className="btn-secondary py-1 px-2 text-[11px]"
                    >
                      {evaluateOnlyMutation.isPending ? 'Checking…' : 'Evaluate'}
                    </button>
                  )}
                </div>
              </div>

              {evaluation?.isStale && (
                <div className="mb-3 flex items-center gap-2 rounded-control border border-[#D99B26]/30 bg-[#D99B26]/10 px-3 py-2 text-[12px] text-[#E8B44B]">
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  {isEditable
                    ? `Policy or invoice fields changed after this evaluation (v${evaluation.policyVersion}). Re-evaluate before submitting.`
                    : `Workspace policy changed after this evaluation (v${evaluation.policyVersion}). Payment preparation will re-validate against the latest policy.`}
                </div>
              )}

              {!evaluation ? (
                <div className="flex items-center justify-between gap-3 py-2 text-[12.5px] text-ink-muted">
                  <span>
                    No deterministic policy evaluation recorded yet. Save corrections or click
                    Evaluate to validate vendor, amount limits, wallet match, and asset allowlist.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  {explanations.map((exp, idx) => (
                    <div
                      key={`${exp.code}-${idx}`}
                      className="flex items-start gap-2.5 text-[12.5px]"
                    >
                      {exp.outcome === 'PASS' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6EBE8E]" strokeWidth={1.8} />
                      ) : exp.outcome === 'APPROVAL_REQUIRED' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E8B44B]" strokeWidth={1.8} />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EA7272]" strokeWidth={1.8} />
                      )}
                      <div className="min-w-0">
                        <span className="font-medium text-ink">{exp.code}</span>
                        <span className="mx-1.5 text-ink-dim">→</span>
                        <span className="text-ink-muted">{exp.message}</span>
                      </div>
                    </div>
                  ))}
                  <div className="mt-2 pt-2 border-t border-border-subtle flex items-center justify-between font-mono text-[10.5px] text-ink-dim">
                    <span>Policy v{evaluation.policyVersion}</span>
                    <span>Evaluated {formatDateTimeUtc(evaluation.evaluatedAt)}</span>
                  </div>
                </div>
              )}
            </div>

            {isSelfApprovalRisk && (
              <div className="rounded-control border border-[#D99B26]/30 bg-[#D99B26]/10 px-3 py-2 text-[12px] text-[#E8B44B]">
                You submitted this invoice for approval. Workspace policy blocks self-approval by
                default — another APPROVER/ADMIN must approve it unless enabled in Policies.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Sticky Bottom Action Bar matching Reference Image 2 */}
      <footer className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-5 py-3">
        <div className="flex items-center gap-3 text-[12.5px] text-ink-muted">
          <FileText className="h-4 w-4 text-ink-dim" strokeWidth={1.5} />
          <span>
            Verification:{' '}
            <span className={failCount > 0 ? 'text-[#EA7272]' : 'text-ink'}>
              {failCount} Error{failCount === 1 ? '' : 's'}
            </span>{' '}
            ·{' '}
            <span className={warnCount > 0 ? 'text-[#E8B44B]' : 'text-ink'}>
              {warnCount} Warning{warnCount === 1 ? '' : 's'}
            </span>{' '}
            · {dirty ? 'Unsaved changes' : evaluation ? `Policy ${evaluation.decision}` : 'Awaiting check'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditable && canEditRole && (
            <button
              type="button"
              onClick={() => saveAndEvaluateMutation.mutate()}
              disabled={saveAndEvaluateMutation.isPending}
              className="btn-secondary"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
              {saveAndEvaluateMutation.isPending ? 'Saving…' : 'Save Corrections'}
            </button>
          )}

          {isEditable && canEditRole && (
            <button
              type="button"
              onClick={() => submitForApprovalMutation.mutate()}
              disabled={submitForApprovalMutation.isPending || evaluation?.decision === 'BLOCKED'}
              title={
                evaluation?.decision === 'BLOCKED'
                  ? 'Resolve blocked policy rules before submitting for approval.'
                  : 'Submit invoice for human approval'
              }
              className="btn-primary"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
              {submitForApprovalMutation.isPending ? 'Submitting…' : 'Submit for Approval'}
            </button>
          )}

          {invoice.status === 'PENDING_APPROVAL' && pendingApproval && (
            <>
              <button
                type="button"
                onClick={() => setRejectOpen(true)}
                disabled={!canApproveRole}
                className="btn-danger"
              >
                Reject Invoice
              </button>
              <button
                type="button"
                onClick={() => approveMutation.mutate()}
                disabled={Boolean(approveDisabledReason) || approveMutation.isPending}
                title={approveDisabledReason ?? 'Approve invoice so XDR can be prepared'}
                className="btn-primary"
              >
                <Zap className="h-3.5 w-3.5" strokeWidth={1.8} />
                {approveMutation.isPending
                  ? 'Approving…'
                  : canPayRole
                    ? 'Approve & Prepare XDR'
                    : 'Approve Invoice'}
              </button>
            </>
          )}

          {invoice.status === 'APPROVED' && (
            <button
              type="button"
              onClick={() => {
                setPayModalError(null);
                setAccountCheck(null);
                setPrepareIdempotencyKey(createIdempotencyKey('pay-prepare'));
                setPayModalOpen(true);
              }}
              disabled={!canPayRole}
              title={!canPayRole ? `Role '${role}' cannot prepare Stellar payments.` : undefined}
              className="btn-primary"
            >
              <Rocket className="h-3.5 w-3.5" strokeWidth={1.6} />
              Prepare Stellar XDR
            </button>
          )}

          {latestPayment && invoice.status !== 'APPROVED' && (
            <button
              type="button"
              onClick={() => navigate(`/payments/${latestPayment.id}`)}
              className="btn-primary"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
              Open Payment Execution
            </button>
          )}
        </div>
      </footer>

      {/* Reject Invoice Modal */}
      <Modal
        open={rejectOpen}
        title="Reject Invoice"
        subtitle="A reason is mandatory and appended permanently to the workspace audit trail."
        onClose={() => setRejectOpen(false)}
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g., Invoice amount exceeds approved PO scope or vendor wallet mismatch"
            className="input-base resize-none"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              disabled={rejectReason.trim().length < 3 || rejectMutation.isPending}
              onClick={() => rejectMutation.mutate()}
              className="btn-danger"
            >
              {rejectMutation.isPending ? 'Rejecting…' : 'Confirm Reject'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Prepare Stellar XDR Modal */}
      <Modal
        open={payModalOpen}
        title="Prepare Unsigned Stellar XDR"
        subtitle="Non-custodial flow: connect your Freighter Testnet wallet, verify trustlines, then generate the unsigned transaction XDR."
        onClose={() => setPayModalOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          {payModalError !== null && <ErrorBanner error={payModalError} />}

          <div className="card-sunken p-3.5 grid grid-cols-2 gap-3 text-[12.5px]">
            <div>
              <div className="label-xs">Amount</div>
              <div className="mt-0.5 font-mono font-medium text-ink tabular">
                {formatAmountDisplay(invoice.amount)} {invoice.assetCode}
              </div>
            </div>
            <div>
              <div className="label-xs">Destination</div>
              <div className="mt-0.5 font-mono text-xs text-ink">
                {truncateKey(invoice.destinationWallet, 6, 6)}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="prep-source-wallet" className="label-xs">
                Source Freighter Public Key (Testnet)
              </label>
              <button
                type="button"
                onClick={() => void handleConnectWalletForPay()}
                disabled={connectingWallet}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#E97D5E] hover:underline"
              >
                <Wallet className="h-3.5 w-3.5" strokeWidth={1.5} />
                {connectingWallet ? 'Connecting…' : 'Connect Freighter'}
              </button>
            </div>
            <input
              id="prep-source-wallet"
              type="text"
              value={sourceWallet}
              onChange={(e) => {
                setSourceWallet(e.target.value.trim());
                setAccountCheck(null);
                setPrepareIdempotencyKey(createIdempotencyKey('pay-prepare'));
              }}
              placeholder="G… (Never paste a secret key S…)"
              className="input-base font-mono text-[12.5px]"
            />
          </div>

          {accountCheck && (
            <div
              className={`rounded-card border p-3.5 text-[12.5px] space-y-2 ${
                accountCheck.ready
                  ? 'border-[#4D9E6E]/30 bg-[#4D9E6E]/10'
                  : 'border-[#D99B26]/30 bg-[#D99B26]/10'
              }`}
            >
              <div className="font-medium text-ink">
                {accountCheck.ready
                  ? 'Testnet accounts & USDC trustlines ready'
                  : 'Pre-flight check reported issues'}
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-ink-muted tabular">
                <div>Source XLM: {accountCheck.source.xlmBalance}</div>
                <div>Source USDC: {accountCheck.source.usdcBalance}</div>
                <div>
                  Source Trustline:{' '}
                  {accountCheck.source.hasUsdcTrustline ? 'Yes' : 'Missing'}
                </div>
                <div>
                  Dest Trustline:{' '}
                  {accountCheck.destination
                    ? accountCheck.destination.hasUsdcTrustline
                      ? 'Yes'
                      : 'Missing'
                    : '—'}
                </div>
              </div>
              {accountCheck.issues.length > 0 && (
                <ul className="list-disc pl-5 text-[12px] text-[#E8B44B] space-y-0.5">
                  {accountCheck.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <button
              type="button"
              disabled={!isStellarPublicKey(sourceWallet) || checkAccountsMutation.isPending}
              onClick={() => checkAccountsMutation.mutate()}
              className="btn-secondary"
            >
              {checkAccountsMutation.isPending ? 'Checking Horizon…' : 'Check Accounts & Trustlines'}
            </button>
            <button
              type="button"
              disabled={
                !isStellarPublicKey(sourceWallet) ||
                accountCheck?.ready !== true ||
                preparePaymentMutation.isPending
              }
              title={
                accountCheck?.ready !== true
                  ? 'Run "Check Accounts & Trustlines" and resolve any issues before preparing XDR.'
                  : undefined
              }
              onClick={() => preparePaymentMutation.mutate()}
              className="btn-primary"
            >
              {preparePaymentMutation.isPending ? 'Preparing XDR…' : 'Generate Unsigned XDR'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
