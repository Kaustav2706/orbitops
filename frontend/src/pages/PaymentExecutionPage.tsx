import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileJson,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { CopyButton } from '../components/CopyButton';
import { CardSkeleton, EmptyState, ErrorBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { api, IS_DEMO_MODE } from '../lib/api';
import {
  buildStellarExplorerTxUrl,
  formatTimestampUtc,
  truncateKey,
} from '../lib/format';
import {
  connectFreighterWallet,
  detectFreighterWallet,
  signPreparedXdrWithFreighter,
  type FreighterWalletState,
} from '../lib/freighter';
import { formatAmountDisplay, formatStroopsToXlm } from '../lib/money';
import {
  canExecutePayments,
  PAYMENT_STATUS_META,
  RECEIPT_STATUS_META,
} from '../lib/status';

interface StepItem {
  key: string;
  title: string;
  description: string;
  timestamp: string | null;
  state: 'completed' | 'active' | 'pending' | 'failed';
}

function getAuditOutcome(action: string): { label: string; tone: 'sage' | 'ochre' | 'crimson' | 'slate' } {
  const upper = action.toUpperCase();
  if (upper.includes('FAIL') || upper.includes('REJECT') || upper.includes('ERROR') || upper.includes('EXPIRE')) {
    return { label: 'FAILED', tone: 'crimson' };
  }
  if (upper.includes('CONFIRM') || upper.includes('VERIF')) {
    return { label: 'VERIFIED', tone: 'sage' };
  }
  if (upper.includes('APPROV')) {
    return { label: 'AUTHORIZED', tone: 'sage' };
  }
  if (upper.includes('SIGN')) {
    return { label: 'SIGNED', tone: 'sage' };
  }
  if (upper.includes('SUBMIT')) {
    return { label: 'SUBMITTED', tone: 'ochre' };
  }
  if (upper.includes('RECONCIL')) {
    return { label: 'RECONCILING', tone: 'ochre' };
  }
  return { label: 'RECORDED', tone: 'slate' };
}

export function PaymentExecutionPage() {
  const { id } = useParams<{ id: string }>();
  const paymentId = id ?? '';
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const canPay = canExecutePayments(activeWorkspace?.role ?? null);

  const [wallet, setWallet] = useState<FreighterWalletState | null>(null);
  const [signingStep, setSigningStep] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const verifyAttemptsRef = useRef(0);

  const stellarConfigQuery = useQuery({
    queryKey: ['stellar-config'],
    queryFn: () => api.stellar.config(),
    staleTime: 5 * 60_000,
  });

  const expectedPassphrase = stellarConfigQuery.data?.networkPassphrase;
  const txTimeoutSeconds = stellarConfigQuery.data?.txTimeoutSeconds ?? 180;
  const maxVerifyAttempts = Math.max(12, Math.ceil(txTimeoutSeconds / 5));

  useEffect(() => {
    void detectFreighterWallet(expectedPassphrase).then(setWallet);
  }, [expectedPassphrase]);

  const paymentQuery = useQuery({
    queryKey: ['payment', activeWorkspace?.id, paymentId],
    queryFn: () => api.payments.get(paymentId),
    enabled: Boolean(activeWorkspace && paymentId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      // Only poll GET /payments/:id while submission is in flight;
      // SUBMITTED / RECONCILIATION_REQUIRED are polled exclusively via verifyQuery to avoid double-polling & 429s.
      if (status === 'SUBMISSION_PENDING') {
        return 4_000;
      }
      return false;
    },
  });

  const payment = paymentQuery.data ?? null;

  // Poll Horizon verification endpoint when payment is SUBMITTED (never auto-confirms locally!)
  const verifyQuery = useQuery({
    queryKey: ['payment-verify', activeWorkspace?.id, paymentId],
    queryFn: () => {
      verifyAttemptsRef.current += 1;
      return api.payments.verify(paymentId);
    },
    enabled:
      Boolean(activeWorkspace && paymentId) &&
      (payment?.status === 'SUBMITTED' || payment?.status === 'RECONCILIATION_REQUIRED'),
    refetchInterval: (query) => {
      const status = query.state.data?.payment.status ?? payment?.status;
      if (status === 'CONFIRMED' || status === 'FAILED' || status === 'EXPIRED') {
        return false;
      }
      if (verifyAttemptsRef.current >= maxVerifyAttempts) {
        return false;
      }
      return 5_000;
    },
    retry: 1,
  });

  // Sync updated payment directly into cache to avoid redundant GET /payments/:id fetches
  useEffect(() => {
    const verifiedPayment = verifyQuery.data?.payment;
    if (!verifiedPayment || !payment) return;
    if (verifiedPayment.status !== payment.status) {
      queryClient.setQueryData(['payment', activeWorkspace?.id, paymentId], verifiedPayment);
      void queryClient.invalidateQueries({ queryKey: ['payment-receipt', activeWorkspace?.id, paymentId] });
      void queryClient.invalidateQueries({ queryKey: ['invoice-history', activeWorkspace?.id, payment.invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
    }
  }, [verifyQuery.data, payment, queryClient, activeWorkspace?.id, paymentId]);

  const receiptQuery = useQuery({
    queryKey: ['payment-receipt', activeWorkspace?.id, paymentId],
    queryFn: () => api.payments.receipt(paymentId),
    enabled: Boolean(activeWorkspace && paymentId && payment),
    retry: false,
  });

  const historyQuery = useQuery({
    queryKey: ['invoice-history', activeWorkspace?.id, payment?.invoiceId],
    queryFn: () => api.invoices.history(payment!.invoiceId),
    enabled: Boolean(activeWorkspace && payment?.invoiceId),
  });

  const manualVerifyMutation = useMutation({
    mutationFn: () => api.payments.verify(paymentId),
    onSuccess: async (res) => {
      setActionError(null);
      if (res.verification.verified && res.payment.status === 'CONFIRMED') {
        setActionNotice('Horizon confirmed ledger settlement. Receipt finalized.');
      } else {
        setActionNotice(
          res.verification.reason ||
            `Verification status: ${res.payment.status}. Still awaiting final ledger settlement.`,
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['payment', activeWorkspace?.id, paymentId] }),
        queryClient.invalidateQueries({ queryKey: ['payment-receipt', activeWorkspace?.id, paymentId] }),
        queryClient.invalidateQueries({ queryKey: ['invoice-history', activeWorkspace?.id, payment?.invoiceId] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
      ]);
    },
    onError: (err) => setActionError(err),
  });

  const handleSignAndSubmit = async () => {
    if (!payment || !payment.unsignedXdr) return;
    setActionError(null);
    setActionNotice(null);
    setSigningStep('Connecting Freighter wallet…');
    try {
      if (payment.expiresAt && Date.now() >= new Date(payment.expiresAt).getTime()) {
        throw new Error(
          'Prepared transaction XDR has expired. Re-prepare the payment from the invoice review screen before signing.',
        );
      }

      let signedXdr: string;
      if (IS_DEMO_MODE) {
        setSigningStep('Demo mode: simulating local Freighter signature…');
        signedXdr = `${payment.unsignedXdr}-demo-signed`;
      } else {
        const nextWallet = await connectFreighterWallet(expectedPassphrase);
        setWallet(nextWallet);
        if (!nextWallet.connected) {
          throw new Error(nextWallet.error || 'Connect your Freighter wallet to sign.');
        }
        if (!nextWallet.isTestnet) {
          throw new Error('Switch Freighter to Stellar Testnet before signing this transaction.');
        }

        setSigningStep('Awaiting local signature in Freighter popup…');
        const res = await signPreparedXdrWithFreighter({
          unsignedXdr: payment.unsignedXdr,
          networkPassphrase: payment.networkPassphrase,
          expectedSourceWallet: payment.sourceWallet,
          expectedPassphrase,
          skipReconnect: true,
        });
        signedXdr = res.signedXdr;
      }

      verifyAttemptsRef.current = 0;

      setSigningStep('Validating signature & submitting to Horizon Testnet…');
      const submitted = await api.payments.submit(payment.id, signedXdr);
      setActionNotice(
        submitted.status === 'RECONCILIATION_REQUIRED'
          ? 'Network response was ambiguous. Payment flagged RECONCILIATION_REQUIRED — verifying against Horizon.'
          : 'Signed transaction broadcast to Stellar Testnet. Polling Horizon until ledger confirmation completes.',
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['payment', activeWorkspace?.id, paymentId] }),
        queryClient.invalidateQueries({ queryKey: ['payment-receipt', activeWorkspace?.id, paymentId] }),
        queryClient.invalidateQueries({ queryKey: ['invoice-history', activeWorkspace?.id, payment.invoiceId] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
      ]);
    } catch (err) {
      setActionError(err);
    } finally {
      setSigningStep(null);
    }
  };

  const handleExportXdrJson = () => {
    if (!payment) return;
    const payload = {
      paymentId: payment.id,
      invoiceId: payment.invoiceId,
      network: payment.network,
      networkPassphrase: payment.networkPassphrase,
      sourceWallet: payment.sourceWallet,
      destination: payment.destination,
      asset: payment.asset,
      assetIssuer: payment.assetIssuer,
      amount: payment.amount,
      sequenceNumber: payment.sequenceNumber,
      preparedTxHash: payment.preparedTxHash,
      unsignedXdr: payment.unsignedXdr,
      transactionHash: payment.transactionHash,
      status: payment.status,
      expiresAt: payment.expiresAt,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orbitops-xdr-${payment.id.slice(0, 8)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadReceiptPdf = async () => {
    if (!payment) return;
    try {
      const { blob, filename } = await api.payments.downloadReceiptPdf(payment.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `orbitops-receipt-${payment.id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err);
    }
  };

  const steps: StepItem[] = useMemo(() => {
    if (!payment) return [];
    const s = payment.status;
    const isConfirmed = s === 'CONFIRMED' && Boolean(payment.transactionHash) && Boolean(payment.confirmedAt);
    const isSubmittedOrLater =
      s === 'SUBMITTED' || s === 'RECONCILIATION_REQUIRED' || isConfirmed;
    const isFailed = s === 'FAILED' || s === 'EXPIRED';

    return [
      {
        key: 'prepared',
        title: 'Prepared XDR',
        description: payment.preparedTxHash
          ? `Unsigned payload generated & policy-checked (${truncateKey(payment.preparedTxHash, 6, 4)})`
          : 'Unsigned transaction envelope prepared',
        timestamp: payment.preparedAt,
        state: 'completed',
      },
      {
        key: 'signing',
        title: 'Awaiting Wallet Signature',
        description: isSubmittedOrLater
          ? 'Signed locally via browser wallet (Freighter). Non-custodial.'
          : isFailed
            ? payment.failureReason || 'Transaction expired or failed before signing.'
            : 'Requires local Ed25519 signature from source Freighter wallet.',
        timestamp: isSubmittedOrLater ? payment.submittedAt : null,
        state: isSubmittedOrLater ? 'completed' : isFailed ? 'failed' : 'active',
      },
      {
        key: 'submitted',
        title: 'Submitted to Network',
        description: isSubmittedOrLater
          ? 'Broadcast to Stellar Testnet Horizon endpoint (SUBMITTED ≠ CONFIRMED)'
          : 'Pending signed XDR anti-tamper verification & broadcast',
        timestamp: payment.submittedAt,
        state: isConfirmed
          ? 'completed'
          : s === 'SUBMITTED' || s === 'RECONCILIATION_REQUIRED'
            ? 'active'
            : isFailed
              ? 'failed'
              : 'pending',
      },
      {
        key: 'verified',
        title: 'Horizon Verified',
        description:
          payment.ledger !== null
            ? `Ledger ${payment.ledger.toLocaleString('en-IN')} verified · result: tx_success`
            : s === 'RECONCILIATION_REQUIRED'
              ? 'Ambiguous submission — reconciling against Testnet Horizon'
              : 'Waiting for backend /verify to confirm ledger inclusion',
        timestamp: isConfirmed ? payment.confirmedAt : null,
        state: isConfirmed ? 'completed' : 'pending',
      },
      {
        key: 'confirmed',
        title: isFailed ? (s === 'EXPIRED' ? 'Expired' : 'Failed') : 'Confirmed',
        description: isConfirmed
          ? `Finalized on ledger ${payment.ledger?.toLocaleString('en-IN') ?? '—'} · Settlement complete`
          : isFailed
            ? payment.failureReason || 'Did not settle on Stellar Testnet.'
            : 'Marked confirmed only after Horizon ledger finality.',
        timestamp: isConfirmed ? payment.confirmedAt : null,
        state: isConfirmed ? 'completed' : isFailed ? 'failed' : 'pending',
      },
    ];
  }, [payment]);

  if (paymentQuery.isLoading) {
    return (
      <div className="space-y-4">
        <CardSkeleton height="h-14" />
        <div className="grid gap-4 lg:grid-cols-2">
          <CardSkeleton height="h-[380px]" />
          <CardSkeleton height="h-[380px]" />
        </div>
      </div>
    );
  }

  if (paymentQuery.isError || !payment) {
    return (
      <div className="space-y-3">
        <Link to="/payments" className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Back to Payments
        </Link>
        <ErrorBanner
          error={paymentQuery.error ?? new Error('Payment not found.')}
          onRetry={() => void paymentQuery.refetch()}
        />
      </div>
    );
  }

  const receipt = receiptQuery.data ?? null;
  const paymentMeta = PAYMENT_STATUS_META[payment.status];
  const receiptMeta = receipt
    ? RECEIPT_STATUS_META[receipt.verificationStatus]
    : RECEIPT_STATUS_META.PENDING;
  const isConfirmed =
    payment.status === 'CONFIRMED' && Boolean(payment.transactionHash) && Boolean(payment.confirmedAt);
  const explorerUrl = payment.transactionHash
    ? buildStellarExplorerTxUrl(payment.transactionHash)
    : null;
  const auditEvents = historyQuery.data?.auditEvents ?? [];

  return (
    <div className="space-y-5">
      {/* Header matching Reference Image 3 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Link
            to="/payments"
            className="inline-flex items-center gap-1 text-[12px] text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Payments
          </Link>
          <span className="text-ink-dim">/</span>
          <h1 className="font-mono text-[18px] font-semibold tracking-tight text-ink">
            Payment #{payment.id.slice(0, 8)}
          </h1>
          <Badge tone={paymentMeta.tone} dot={!isConfirmed}>
            {isConfirmed && <CheckCircle2 className="h-3 w-3 text-[#6EBE8E]" strokeWidth={1.8} />}
            {paymentMeta.label.toUpperCase()}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportXdrJson}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <FileJson className="h-3.5 w-3.5" strokeWidth={1.5} />
            Export XDR (JSON)
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadReceiptPdf()}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            Download Receipt PDF
          </button>
          {explorerUrl && (
            <a
              href={explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary py-1.5 px-3 text-xs"
            >
              View Ledger
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </a>
          )}
        </div>
      </div>

      {actionError !== null && <ErrorBanner error={actionError} />}
      {actionNotice && (
        <div className="flex items-center justify-between rounded-card border border-[#4D9E6E]/25 bg-[#4D9E6E]/10 px-4 py-2.5 text-[12.5px] text-[#6EBE8E]">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-xs text-ink-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two-column Lifecycle + Cryptographic Receipt */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* LEFT COLUMN: Transaction State Machine Stepper */}
        <section className="card flex flex-col justify-between p-5">
          <div>
            <div className="mb-4 border-b border-border pb-3">
              <h2 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink">
                Transaction State Machine
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-ink-dim">
                Testnet Lifecycle · SUBMITTED is never treated as CONFIRMED
              </p>
            </div>

            <ol className="space-y-4">
              {steps.map((step, idx) => (
                <li key={step.key} className="relative flex items-start justify-between gap-4">
                  {idx < steps.length - 1 && (
                    <span
                      className={`absolute left-[9px] top-6 h-[calc(100%-4px)] w-[1.5px] ${
                        step.state === 'completed' ? 'bg-sage/60' : 'bg-border'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 shrink-0 bg-surface">
                      {step.state === 'completed' ? (
                        <CheckCircle2 className="h-5 w-5 text-sage" strokeWidth={1.8} />
                      ) : step.state === 'active' ? (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-terracotta bg-terracotta/15">
                          <span className="h-2 w-2 rounded-full bg-terracotta" />
                        </span>
                      ) : step.state === 'failed' ? (
                        <XCircle className="h-5 w-5 text-crimson" strokeWidth={1.8} />
                      ) : (
                        <Clock className="h-5 w-5 text-ink-dim" strokeWidth={1.5} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-[13.5px] font-medium ${
                          step.state === 'active'
                            ? 'text-[#E97D5E]'
                            : step.state === 'completed'
                              ? 'text-ink'
                              : step.state === 'failed'
                                ? 'text-[#EA7272]'
                                : 'text-ink-muted'
                        }`}
                      >
                        {idx + 1}. {step.title}
                      </div>
                      <p className="mt-0.5 text-[12px] text-ink-muted">{step.description}</p>
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-[10.5px] text-ink-dim tabular whitespace-nowrap">
                    {step.timestamp ? formatTimestampUtc(step.timestamp) : '—'}
                  </div>
                </li>
              ))}
            </ol>

            {/* Transaction Hash Block */}
            {payment.transactionHash && (
              <div className="card-sunken mt-5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] uppercase tracking-wider text-ink-dim">
                    Tx Hash
                  </span>
                  <CopyButton value={payment.transactionHash} label="Copy transaction hash" />
                </div>
                <div className="mt-1 break-all font-mono text-[11.5px] text-ink tabular">
                  {payment.transactionHash}
                </div>
                <div
                  className={`mt-1.5 font-mono text-[10px] uppercase tracking-wider ${
                    isConfirmed ? 'text-[#6EBE8E]' : 'text-[#E8B44B]'
                  }`}
                >
                  {isConfirmed ? 'Immutable Chain Record' : 'Awaiting Horizon Finality'}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Signing / Verification Controls */}
          <div className="mt-5 border-t border-border pt-4 space-y-3">
            {payment.status === 'PREPARED' && (
              <>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-ink-muted">
                    Freighter:{' '}
                    {wallet?.connected && wallet.isTestnet ? (
                      <span className="font-mono text-[#6EBE8E]">
                        {truncateKey(wallet.address, 5, 4)} (Testnet)
                      </span>
                    ) : wallet?.connected && !wallet.isTestnet ? (
                      <span className="text-[#EA7272]">Wrong network ({wallet.network})</span>
                    ) : (
                      <span className="text-ink-dim">Not connected</span>
                    )}
                  </span>
                  <span className="font-mono text-[10.5px] text-ink-dim">
                    Never share secret keys
                  </span>
                </div>
                {signingStep && (
                  <div className="rounded-control border border-[#5C7CFA]/30 bg-[#5C7CFA]/10 px-3 py-2 text-[12px] text-[#89A0FC]">
                    {signingStep}
                  </div>
                )}
                <button
                  type="button"
                  disabled={!canPay || !payment.unsignedXdr || Boolean(signingStep)}
                  onClick={() => void handleSignAndSubmit()}
                  title={!canPay ? 'ADMIN or APPROVER role required to execute payments.' : undefined}
                  className="btn-primary w-full py-2.5"
                >
                  <Wallet className="h-4 w-4" strokeWidth={1.6} />
                  {signingStep ? 'Processing in Freighter…' : 'Sign with Freighter & Submit to Testnet'}
                </button>
              </>
            )}

            {(payment.status === 'SUBMITTED' ||
              payment.status === 'SUBMISSION_PENDING' ||
              payment.status === 'RECONCILIATION_REQUIRED') && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[12px] text-[#E8B44B]">
                  <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.6} />
                  Polling Horizon Testnet every 4s for finality…
                </div>
                <button
                  type="button"
                  disabled={manualVerifyMutation.isPending}
                  onClick={() => manualVerifyMutation.mutate()}
                  className="btn-secondary shrink-0 py-1.5 px-3 text-xs"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${manualVerifyMutation.isPending ? 'animate-spin' : ''}`}
                    strokeWidth={1.5}
                  />
                  Verify Now
                </button>
              </div>
            )}

            {(payment.status === 'FAILED' || payment.status === 'EXPIRED') && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] text-[#EA7272]">
                  {payment.failureReason || 'Transaction did not settle.'}
                </span>
                <Link
                  to={`/invoices/${payment.invoiceId}`}
                  className="btn-secondary shrink-0 py-1.5 px-3 text-xs"
                >
                  Return to Invoice
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Cryptographic Receipt Summary Card */}
        <section className="card flex flex-col justify-between p-5">
          <div>
            <div className="mb-4 border-b border-border pb-3 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink">
                  Cryptographic Receipt Summary
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-ink-dim">
                  {receipt?.receiptNumber ?? 'PENDING RECEIPT'} · Stellar Testnet Specification
                </p>
              </div>
              <ShieldCheck
                className={`h-5 w-5 shrink-0 ${isConfirmed ? 'text-sage' : 'text-ink-dim'}`}
                strokeWidth={1.5}
              />
            </div>

            <div className="mb-5">
              <div className="font-mono text-[30px] font-semibold leading-none tracking-tight text-ink tabular">
                {formatAmountDisplay(payment.amount)}{' '}
                <span className="text-[18px] text-ink-muted">{payment.asset}</span>
              </div>
              <div className="mt-1.5 text-[12px] text-ink-muted">
                Asset Issuer:{' '}
                <span className="font-mono text-[11px] text-ink">
                  {truncateKey(payment.assetIssuer, 6, 6)}
                </span>
              </div>
            </div>

            <dl className="divide-y divide-border border-t border-b border-border text-[12.5px]">
              <div className="grid grid-cols-2 gap-4 py-3">
                <div>
                  <dt className="label-xs">Recipient Public Key</dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-mono text-xs text-ink">
                    <span title={payment.destination}>{truncateKey(payment.destination, 5, 5)}</span>
                    <CopyButton value={payment.destination} label="Copy recipient key" />
                  </dd>
                  {receipt?.vendor.name && (
                    <div className="mt-0.5 truncate text-[11px] text-ink-dim">
                      {receipt.vendor.name}
                    </div>
                  )}
                </div>
                <div>
                  <dt className="label-xs">Sender Public Key</dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-mono text-xs text-ink">
                    <span title={payment.sourceWallet}>{truncateKey(payment.sourceWallet, 5, 5)}</span>
                    <CopyButton value={payment.sourceWallet} label="Copy sender key" />
                  </dd>
                  <div className="mt-0.5 text-[11px] text-ink-dim">Source Account</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 py-3">
                <div>
                  <dt className="label-xs">Network Fee</dt>
                  <dd className="mt-1 font-mono text-xs text-ink tabular">
                    {receipt?.feeCharged
                      ? `${formatStroopsToXlm(receipt.feeCharged)} XLM`
                      : payment.maxFeeBaseUnits !== null
                        ? `≤ ${formatStroopsToXlm(payment.maxFeeBaseUnits)} XLM (max)`
                        : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="label-xs">Asset Type</dt>
                  <dd className="mt-1 font-mono text-xs text-ink">
                    {payment.asset} (Stellar Testnet)
                  </dd>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 py-3">
                <div>
                  <dt className="label-xs">Sequence Number</dt>
                  <dd className="mt-1 font-mono text-xs text-ink tabular">
                    {payment.sequenceNumber ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="label-xs">Invoice Reference</dt>
                  <dd className="mt-1 font-mono text-xs text-ink">
                    <Link
                      to={`/invoices/${payment.invoiceId}`}
                      className="hover:text-terracotta transition-colors duration-fast"
                    >
                      {receipt?.invoice.invoiceNumber ?? `#${payment.invoiceId.slice(0, 8)}`}
                    </Link>
                  </dd>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 py-3">
                <div>
                  <dt className="label-xs">Ledger Sequence</dt>
                  <dd className="mt-1 font-mono text-xs text-ink tabular">
                    {payment.ledger !== null ? payment.ledger.toLocaleString('en-IN') : 'Pending'}
                  </dd>
                </div>
                <div>
                  <dt className="label-xs">Settlement Status</dt>
                  <dd className="mt-1">
                    <Badge tone={receiptMeta.tone} dot>
                      {receiptMeta.label}
                    </Badge>
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="mt-5">
            {explorerUrl ? (
              <a
                href={explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary w-full py-2.5"
              >
                View on Stellar Testnet Explorer
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
              </a>
            ) : (
              <button type="button" disabled className="btn-secondary w-full py-2.5">
                Explorer link available once transaction hash is broadcast
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Chronological Audit Trail Table */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-surface-sunken px-5 py-3">
          <div>
            <h2 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink">
              Chronological Audit Trail
            </h2>
            <p className="font-mono text-[11px] text-ink-dim tabular">
              [ {auditEvents.length} Event{auditEvents.length === 1 ? '' : 's'} Logged ]
            </p>
          </div>
        </div>

        {historyQuery.isError ? (
          <div className="p-4">
            <ErrorBanner error={historyQuery.error} onRetry={() => void historyQuery.refetch()} />
          </div>
        ) : auditEvents.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No audit events returned yet"
              description="State transitions, policy evaluations, approvals, and payment events will appear chronologically here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken/60">
                  <th className="label-xs px-5 py-2.5">Timestamp</th>
                  <th className="label-xs px-4 py-2.5">Actor / Role</th>
                  <th className="label-xs px-4 py-2.5">Activity / Event</th>
                  <th className="label-xs px-5 py-2.5 text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {auditEvents.map((ev) => {
                  const outcome = getAuditOutcome(ev.action);
                  return (
                    <tr key={ev.id} className="hover:bg-surface-hover transition-colors duration-fast">
                      <td className="px-5 py-2.5 text-[11.5px] text-ink-muted tabular whitespace-nowrap">
                        {formatTimestampUtc(ev.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-sans text-[12.5px] text-ink whitespace-nowrap">
                        {ev.actor ? ev.actor.name : 'Policy Engine / System'}
                      </td>
                      <td className="px-4 py-2.5 font-sans text-[12.5px] text-ink-muted">
                        <span className="font-mono text-[11.5px] text-ink">{ev.action}</span>
                        <span className="mx-1.5 text-ink-dim">·</span>
                        <span>
                          {ev.entityType} {ev.entityId.slice(0, 8)}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        <Badge tone={outcome.tone} mono>
                          {outcome.label}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
