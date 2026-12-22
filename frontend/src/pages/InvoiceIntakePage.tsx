import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  FileText,
  FileUp,
  PenLine,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { formatBytes, isStellarPublicKey, mergeGstinIntoDescription } from '../lib/format';
import { isValidPositiveDecimal } from '../lib/money';
import { canEditInvoices } from '../lib/status';

const ALLOWED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];
const ALLOWED_MIMES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function InvoiceIntakePage() {
  const { activeWorkspace } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canCreate = canEditInvoices(activeWorkspace?.role ?? null);
  const [mode, setMode] = useState<'upload' | 'manual'>('upload');

  // Upload mode state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadVendorId, setUploadVendorId] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [runExtractAfter, setRunExtractAfter] = useState(true);

  // Manual mode state
  const [vendorId, setVendorId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [assetCode, setAssetCode] = useState('USDC');
  const [currency, setCurrency] = useState('USD');
  const [destinationWallet, setDestinationWallet] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [gstin, setGstin] = useState('');
  const [description, setDescription] = useState('');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const vendorsQuery = useQuery({
    queryKey: ['vendors', activeWorkspace?.id],
    queryFn: () => api.vendors.list(),
    enabled: Boolean(activeWorkspace),
  });

  const validateFile = (file: File): string | null => {
    const lower = file.name.toLowerCase();
    const extOk = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    const mimeOk = ALLOWED_MIMES.includes(file.type) || extOk;
    if (!mimeOk || !extOk) {
      return `Unsupported file type. Upload a PDF, PNG, JPEG, or WEBP document.`;
    }
    if (file.size === 0) {
      return 'Selected file is empty.';
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return `File exceeds the 10 MB limit (${formatBytes(file.size)}).`;
    }
    return null;
  };

  const handleFileChosen = (file: File | null) => {
    setValidationError(null);
    setSubmitError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const err = validateFile(file);
    if (err) {
      setValidationError(err);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleFileChosen(file);
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error('Select a PDF or image invoice first.');
      const draft = await api.invoices.create({
        ...(uploadVendorId ? { vendorId: uploadVendorId } : {}),
        ...(uploadNotes.trim() ? { description: uploadNotes.trim() } : {}),
        assetCode: 'USDC',
        currency: 'USD',
      });
      await api.invoices.uploadDocument(draft.id, selectedFile);
      let extractErrorMessage: string | null = null;
      if (runExtractAfter) {
        try {
          await api.invoices.extract(draft.id);
        } catch (err) {
          extractErrorMessage =
            err instanceof Error
              ? err.message
              : 'Automatic AI extraction failed. Retry extraction or fill fields manually.';
        }
      }
      return { created: draft, extractErrorMessage };
    },
    onSuccess: ({ created, extractErrorMessage }) => {
      if (extractErrorMessage) {
        navigate(`/invoices/${created.id}?extractError=1`, {
          state: { extractErrorMessage },
        });
      } else {
        navigate(`/invoices/${created.id}`);
      }
    },
    onError: (err) => setSubmitError(err),
  });

  const manualMutation = useMutation({
    mutationFn: async () => {
      const mergedDescription = mergeGstinIntoDescription(description, gstin);
      return api.invoices.create({
        ...(vendorId ? { vendorId } : {}),
        ...(vendorName.trim() ? { vendorName: vendorName.trim() } : {}),
        ...(invoiceNumber.trim() ? { invoiceNumber: invoiceNumber.trim() } : {}),
        amount: amount.trim(),
        currency: currency.trim().toUpperCase() || 'USD',
        assetCode: assetCode.trim().toUpperCase() || 'USDC',
        ...(destinationWallet.trim() ? { destinationWallet: destinationWallet.trim() } : {}),
        ...(invoiceDate ? { invoiceDate } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(mergedDescription ? { description: mergedDescription } : {}),
      });
    },
    onSuccess: (created) => {
      navigate(`/invoices/${created.id}`);
    },
    onError: (err) => setSubmitError(err),
  });

  const handleVendorSelect = (selectedId: string) => {
    setVendorId(selectedId);
    const v = (vendorsQuery.data ?? []).find((item) => item.id === selectedId);
    if (v) {
      setVendorName(v.name);
      setDestinationWallet(v.walletAddress);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSubmitError(null);

    if (mode === 'upload') {
      if (!selectedFile) {
        setValidationError('Drop or choose an invoice document (PDF, PNG, JPEG, or WEBP).');
        return;
      }
      uploadMutation.mutate();
      return;
    }

    if (!vendorName.trim() && !vendorId) {
      setValidationError('Enter a vendor name or select a registered vendor.');
      return;
    }
    if (!invoiceNumber.trim()) {
      setValidationError('Enter an invoice number.');
      return;
    }
    if (!amount.trim() || !isValidPositiveDecimal(amount.trim())) {
      setValidationError('Enter a positive decimal amount with up to 7 decimal places (e.g., 42850.00).');
      return;
    }
    if (destinationWallet.trim() && !isStellarPublicKey(destinationWallet.trim())) {
      setValidationError('Destination wallet must be a valid 56-character Stellar G… public key.');
      return;
    }
    if (invoiceDate && dueDate && new Date(dueDate).getTime() < new Date(invoiceDate).getTime()) {
      setValidationError('Due date cannot be earlier than invoice date.');
      return;
    }

    manualMutation.mutate();
  };

  const duplicateId =
    submitError instanceof ApiError &&
    submitError.code === 'DUPLICATE_INVOICE' &&
    submitError.details &&
    typeof submitError.details === 'object' &&
    'duplicateInvoiceId' in submitError.details
      ? String((submitError.details as { duplicateInvoiceId: unknown }).duplicateInvoiceId)
      : null;

  const isBusy = uploadMutation.isPending || manualMutation.isPending;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="mb-1.5 inline-flex items-center gap-1.5 text-[12px] text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back to Invoice Queue
          </Link>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink">Create Invoice</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Upload a document for AI-assisted extraction or enter structured fields manually. All
            invoices require human review and policy verification before payment.
          </p>
        </div>
      </div>

      {!canCreate && (
        <div className="rounded-card border border-[#D99B26]/30 bg-[#D99B26]/10 px-4 py-3 text-[13px] text-[#E8B44B] flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.6} />
          Your role ({activeWorkspace?.role}) is read-only for invoice creation. Submitting will
          return a backend 403 error.
        </div>
      )}

      {/* Mode Toggle */}
      <div className="grid grid-cols-2 rounded-control border border-border bg-surface-sunken p-1">
        <button
          type="button"
          onClick={() => {
            setMode('upload');
            setValidationError(null);
            setSubmitError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-[5px] py-2 text-[13px] font-medium transition-colors duration-fast ${
            mode === 'upload' ? 'bg-surface text-ink border border-border' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <FileUp className="h-4 w-4" strokeWidth={1.5} />
          Document Upload
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('manual');
            setValidationError(null);
            setSubmitError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-[5px] py-2 text-[13px] font-medium transition-colors duration-fast ${
            mode === 'manual' ? 'bg-surface text-ink border border-border' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <PenLine className="h-4 w-4" strokeWidth={1.5} />
          Manual Entry
        </button>
      </div>

      {validationError && (
        <div className="rounded-card border border-[#D99B26]/30 bg-[#D99B26]/10 px-4 py-3 text-[13px] text-[#E8B44B]">
          {validationError}
        </div>
      )}

      {submitError !== null && (
        <div className="space-y-2">
          <ErrorBanner error={submitError} />
          {duplicateId && (
            <div className="flex items-center justify-between rounded-card border border-[#D99B26]/30 bg-[#D99B26]/10 px-4 py-2.5 text-[12.5px] text-[#E8B44B]">
              <span>A matching invoice fingerprint already exists in this workspace.</span>
              <Link
                to={`/invoices/${duplicateId}`}
                className="font-medium underline hover:text-ink whitespace-nowrap ml-3"
              >
                Open existing invoice
              </Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="card p-6 space-y-5" noValidate>
        {mode === 'upload' ? (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-card border border-dashed px-6 py-12 text-center transition-colors duration-fast ${
                dragActive
                  ? 'border-terracotta bg-terracotta/10'
                  : selectedFile
                    ? 'border-[#4D9E6E]/50 bg-[#4D9E6E]/8'
                    : 'border-border-strong bg-canvas hover:border-ink-dim hover:bg-surface-sunken'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleFileChosen(e.target.files?.[0] ?? null)}
              />

              {selectedFile ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-card border border-[#4D9E6E]/30 bg-[#4D9E6E]/12 text-[#6EBE8E]">
                    <FileText className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <div className="font-mono text-[13px] font-medium text-ink">
                    {selectedFile.name}
                  </div>
                  <div className="font-mono text-[11.5px] text-ink-muted tabular">
                    {formatBytes(selectedFile.size)} · {selectedFile.type || 'document'}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleFileChosen(null);
                    }}
                    className="mt-1 inline-flex items-center gap-1 rounded-control border border-border px-2.5 py-1 text-[11.5px] text-ink-muted hover:bg-surface-hover hover:text-ink"
                  >
                    <X className="h-3 w-3" strokeWidth={1.5} />
                    Remove file
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-card border border-border bg-surface text-ink-muted">
                    <Upload className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <p className="text-[13.5px] font-medium text-ink">
                    Drop invoice document here, or click to browse
                  </p>
                  <p className="mt-1 text-[12px] text-ink-muted">
                    PDF, PNG, JPEG, or WEBP · Max 10 MB · Stored privately outside public routes
                  </p>
                </>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="upload-vendor" className="label-xs mb-1.5 block">
                  Pre-link Vendor <span className="normal-case text-ink-dim">(optional)</span>
                </label>
                <select
                  id="upload-vendor"
                  value={uploadVendorId}
                  onChange={(e) => setUploadVendorId(e.target.value)}
                  className="input-base"
                >
                  <option value="">Detect during review</option>
                  {(vendorsQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.isApproved ? '(Approved)' : '(Unapproved)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="upload-notes" className="label-xs mb-1.5 block">
                  Internal Note / GSTIN Ref{' '}
                  <span className="normal-case text-ink-dim">(optional)</span>
                </label>
                <input
                  id="upload-notes"
                  type="text"
                  value={uploadNotes}
                  onChange={(e) => setUploadNotes(e.target.value)}
                  placeholder="e.g., GSTIN: 29AAFCS8291M1Z5"
                  className="input-base font-mono text-[13px]"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-control border border-border bg-canvas px-3.5 py-3 cursor-pointer">
              <input
                type="checkbox"
                checked={runExtractAfter}
                onChange={(e) => setRunExtractAfter(e.target.checked)}
                className="mt-0.5 accent-[#D95D39]"
              />
              <div>
                <div className="text-[13px] font-medium text-ink">
                  Trigger AI field extraction immediately after upload
                </div>
                <div className="text-[12px] text-ink-muted">
                  Routes securely through the Node API to propose fields for your review. Never
                  approves vendors or executes payments automatically.
                </div>
              </div>
            </label>
          </>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="manual-vendor-select" className="label-xs mb-1.5 block">
                  Registered Vendor <span className="normal-case text-ink-dim">(optional)</span>
                </label>
                <select
                  id="manual-vendor-select"
                  value={vendorId}
                  onChange={(e) => handleVendorSelect(e.target.value)}
                  className="input-base"
                >
                  <option value="">Select workspace vendor…</option>
                  {(vendorsQuery.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.isApproved ? '· Approved' : '· Unapproved'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="manual-vendor-name" className="label-xs mb-1.5 block">
                  Vendor Name
                </label>
                <input
                  id="manual-vendor-name"
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g., Kaveri Cloud Systems Pvt Ltd"
                  className="input-base"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="manual-inv-num" className="label-xs mb-1.5 block">
                  Invoice Number
                </label>
                <input
                  id="manual-inv-num"
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="e.g., INV-2026-0842"
                  className="input-base font-mono"
                />
              </div>
              <div>
                <label htmlFor="manual-gstin" className="label-xs mb-1.5 block">
                  Tax ID / GSTIN <span className="normal-case text-ink-dim">(saved in notes)</span>
                </label>
                <input
                  id="manual-gstin"
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="e.g., 29AAFCS8291M1Z5"
                  className="input-base font-mono"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="manual-amount" className="label-xs mb-1.5 block">
                  Total Amount (Exact Decimal String)
                </label>
                <input
                  id="manual-amount"
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g., 42850.00"
                  className="input-base font-mono tabular"
                />
              </div>
              <div>
                <label htmlFor="manual-asset" className="label-xs mb-1.5 block">
                  Settlement Asset
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    id="manual-asset"
                    type="text"
                    value={assetCode}
                    onChange={(e) => setAssetCode(e.target.value.toUpperCase())}
                    className="input-base font-mono"
                    aria-label="Asset code"
                  />
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    className="input-base font-mono"
                    aria-label="Invoice currency"
                    placeholder="USD"
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="manual-wallet" className="label-xs mb-1.5 block">
                Stellar Destination Address
              </label>
              <input
                id="manual-wallet"
                type="text"
                value={destinationWallet}
                onChange={(e) => setDestinationWallet(e.target.value.trim())}
                placeholder="G… (56-character Stellar Testnet public key)"
                className="input-base font-mono text-[12.5px]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="manual-date" className="label-xs mb-1.5 block">
                  Invoice Date
                </label>
                <input
                  id="manual-date"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="input-base font-mono"
                />
              </div>
              <div>
                <label htmlFor="manual-due-date" className="label-xs mb-1.5 block">
                  Due Date
                </label>
                <input
                  id="manual-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-base font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="manual-desc" className="label-xs mb-1.5 block">
                Description / Line Summary
              </label>
              <textarea
                id="manual-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Cloud infrastructure support and node operations for Nov 2026"
                className="input-base resize-none"
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-4">
          <Link to="/" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" disabled={isBusy} className="btn-primary">
            {isBusy
              ? mode === 'upload'
                ? runExtractAfter
                  ? 'Uploading & extracting…'
                  : 'Uploading document…'
                : 'Creating invoice…'
              : mode === 'upload'
                ? 'Upload & Open Review'
                : 'Create & Open Review'}
            <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>
      </form>
    </div>
  );
}
