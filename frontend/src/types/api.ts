/**
 * Exact TypeScript representations of OrbitOps backend DTOs
 * verified against docs/handover/* and backend/src/modules/*.
 */

export type WorkspaceRole = 'ADMIN' | 'REQUESTER' | 'APPROVER' | 'VIEWER';

export type InvoiceStatus =
  | 'DRAFT'
  | 'EXTRACTED'
  | 'NEEDS_CORRECTION'
  | 'BLOCKED'
  | 'READY_FOR_APPROVAL'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'PAYMENT_PREPARED'
  | 'SUBMITTED'
  | 'CONFIRMED'
  | 'FAILED'
  | 'RECONCILIATION_REQUIRED';

export type PolicyDecision = 'ALLOWED' | 'BLOCKED' | 'NEEDS_APPROVAL';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type PaymentStatus =
  | 'PREPARED'
  | 'SUBMISSION_PENDING'
  | 'SUBMITTED'
  | 'CONFIRMED'
  | 'FAILED'
  | 'RECONCILIATION_REQUIRED'
  | 'EXPIRED';

export type ReceiptVerificationStatus =
  | 'PENDING'
  | 'SUBMITTED'
  | 'CONFIRMED'
  | 'FAILED'
  | 'EXPIRED'
  | 'RECONCILIATION_REQUIRED';

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: {
      status: 'up' | 'down';
      latencyMs?: number;
    };
  };
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuthWorkspaceSummary {
  workspaceId: string;
  name?: string;
  workspaceName?: string;
  role: WorkspaceRole;
  joinedAt?: string;
}

export interface AuthSessionResponse {
  user: PublicUser;
  workspaces: AuthWorkspaceSummary[];
  accessToken: string;
  tokenType?: 'Bearer';
  expiresIn: string;
}

export interface AuthMeResponse {
  user: PublicUser;
  workspaces: AuthWorkspaceSummary[];
}

export interface WorkspaceListItem {
  id: string;
  name: string;
  role: WorkspaceRole;
  joinedAt: string;
  createdAt: string;
}

export interface WorkspaceDetail {
  id: string;
  name: string;
  role: WorkspaceRole;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  policy: {
    autoApproveLimit: string;
    maxSinglePaymentLimit: string;
    requireApprovalAbove: string;
    allowSelfApproval: boolean;
  } | null;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export interface WorkspacePolicy {
  id: string;
  workspaceId: string;
  autoApproveLimit: string;
  maxSinglePaymentLimit: string;
  requireApprovalAbove: string;
  allowSelfApproval: boolean;
  requireApprovedVendor: boolean;
  requireCompleteExtraction: boolean;
  minApprovers: number;
  allowedCurrencies: string[] | null;
  allowedAssetCodes: string[] | null;
  version: number;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateWorkspacePolicyPayload {
  maxSinglePaymentLimit: string;
  requireApprovalAbove: string;
  autoApproveLimit?: string;
  allowSelfApproval?: boolean;
  requireApprovedVendor?: boolean;
  requireCompleteExtraction?: boolean;
  minApprovers?: number;
  allowedCurrencies?: string[] | null;
  allowedAssetCodes?: string[] | null;
}

export interface PolicyRuleExplanation {
  code: string;
  rule: string;
  outcome: 'PASS' | 'FAIL' | 'APPROVAL_REQUIRED';
  message: string;
}

export interface PolicyEvaluation {
  id: string;
  workspaceId: string;
  invoiceId: string;
  policyId: string;
  policyVersion: number;
  evaluatedBy: string | null;
  decision: PolicyDecision;
  reasonCodes: string[];
  explanations: PolicyRuleExplanation[];
  policySnapshot: {
    policyId?: string;
    policyVersion?: number;
    maxSinglePaymentLimit?: string;
    requireApprovalAbove?: string;
    autoApproveLimit?: string;
    allowSelfApproval?: boolean;
    requireApprovedVendor?: boolean;
    requireCompleteExtraction?: boolean;
    minApprovers?: number;
    allowedCurrencies?: string[] | null;
    allowedAssetCodes?: string[] | null;
  };
  invoiceAmount: string | null;
  invoiceStatusBefore: InvoiceStatus;
  invoiceStatusAfter: InvoiceStatus;
  evaluatedAt: string;
  isStale?: boolean;
}

export interface Vendor {
  id: string;
  workspaceId: string;
  name: string;
  email: string | null;
  contactDetails: string | null;
  walletAddress: string;
  isApproved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVendorPayload {
  name: string;
  walletAddress: string;
  email?: string;
  contactDetails?: string;
}

export interface UpdateVendorPayload {
  name?: string;
  email?: string | null;
  contactDetails?: string | null;
  walletAddress?: string;
  isApproved?: boolean;
}

export interface InvoiceLineItem {
  description: string;
  quantity?: string | null;
  unit_price?: string | null;
  line_total?: string | null;
}

export interface Invoice {
  id: string;
  workspaceId: string;
  vendorId: string | null;
  createdBy: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  description: string | null;
  amount: string | null;
  currency: string;
  assetCode: string;
  destinationWallet: string | null;
  invoiceFingerprint: string | null;
  hasDocument: boolean;
  fileMimeType: string | null;
  fileOriginalName: string | null;
  fileSizeBytes: number | null;
  lineItems: InvoiceLineItem[] | unknown;
  status: InvoiceStatus;
  policyStatus?: PolicyDecision | null;
  policyReason?: string | null;
  createdAt: string;
  updatedAt: string;
  vendor: {
    id: string;
    name: string;
    walletAddress: string;
    isApproved: boolean;
  } | null;
}

export interface CreateInvoicePayload {
  vendorId?: string;
  vendorName?: string;
  invoiceNumber?: string;
  amount?: string;
  currency?: string;
  assetCode?: string;
  destinationWallet?: string;
  invoiceDate?: string;
  dueDate?: string;
  description?: string;
}

export interface UpdateInvoicePayload {
  vendorId?: string | null;
  vendorName?: string | null;
  invoiceNumber?: string | null;
  amount?: string | null;
  currency?: string;
  assetCode?: string;
  destinationWallet?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  description?: string | null;
}

export interface ExtractedFields {
  vendor_name?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  due_date?: string | null;
  total_amount?: string | null;
  currency?: string | null;
  destination_wallet?: string | null;
  description?: string | null;
  line_items?: InvoiceLineItem[];
}

export interface ExtractionConfidence {
  overall?: number;
  vendor_name?: number;
  invoice_number?: number;
  invoice_date?: number;
  due_date?: number;
  total_amount?: number;
  currency?: number;
  destination_wallet?: number;
}

export interface InvoiceExtraction {
  id: string;
  invoiceId: string;
  idempotencyKey: string | null;
  documentSha256: string | null;
  extractionStatus: 'SUCCEEDED' | 'NEEDS_CORRECTION' | 'FAILED' | string;
  extractionMethod: string | null;
  extractedData: ExtractedFields | Record<string, unknown>;
  confidenceData: ExtractionConfidence | Record<string, unknown>;
  warnings: string[] | unknown;
  provider: string;
  model: string | null;
  latencyMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface ExtractInvoiceResult {
  invoice: Invoice;
  extraction: InvoiceExtraction;
  idempotentReplay: boolean;
}

export interface ActorSummary {
  id: string;
  name: string;
  email: string;
}

export interface ApprovalDecision {
  id: string;
  approverId: string;
  decision: ApprovalStatus;
  reason: string | null;
  decidedAt: string;
  approver: ActorSummary;
}

export interface ApprovalRequest {
  id: string;
  workspaceId: string;
  invoiceId: string;
  policyEvaluationId: string | null;
  policyVersion: number;
  requiredApprovals: number;
  requestedBy: string;
  approverId: string | null;
  status: ApprovalStatus;
  reason: string | null;
  version: number;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  requester: ActorSummary;
  approver: ActorSummary | null;
  invoice: {
    id: string;
    invoiceNumber: string | null;
    vendorName: string | null;
    amount: string | null;
    currency: string;
    assetCode: string;
    destinationWallet: string | null;
    status: InvoiceStatus;
  };
  decisions: ApprovalDecision[];
}

export interface StellarConfig {
  network: 'testnet';
  networkPassphrase: string;
  horizonUrl: string;
  rpcUrl: string;
  usdcAssetCode: string;
  usdcIssuer: string;
  usdcAssetId: string;
  txTimeoutSeconds: number;
  maxFeeBaseUnits: number;
}

export interface StellarAccountCheckResponse {
  ready: boolean;
  issues: string[];
  asset: {
    valid?: boolean;
    exists?: boolean;
    code?: string;
    issuer?: string;
  };
  source: {
    publicKey: string;
    exists: boolean;
    xlmBalance: string;
    xlmAvailableForFee: string;
    hasUsdcTrustline: boolean;
    usdcAuthorized: boolean;
    usdcBalance: string;
    usdcAvailableToSend: string;
  };
  destination: {
    publicKey: string;
    exists: boolean;
    hasUsdcTrustline: boolean;
    usdcAuthorized: boolean;
    usdcBalance: string;
  } | null;
}

export interface Payment {
  id: string;
  workspaceId: string;
  invoiceId: string;
  approvalRequestId: string | null;
  policyEvaluationId: string | null;
  policyVersion: number;
  initiatedBy: string;
  idempotencyKey: string;
  network: 'testnet' | string;
  networkPassphrase: string;
  asset: string;
  assetIssuer: string;
  amount: string;
  sourceWallet: string;
  destination: string;
  sequenceNumber: string | null;
  maxFeeBaseUnits: number | null;
  unsignedXdr: string | null;
  preparedTxHash: string | null;
  transactionHash: string | null;
  status: PaymentStatus;
  ledger: number | null;
  failureReason: string | null;
  receiptData: Record<string, unknown> | null;
  expiresAt: string | null;
  preparedAt: string;
  submittedAt: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PreparePaymentResult {
  payment: Payment;
  idempotentReplay: boolean;
}

export interface VerifyPaymentResult {
  payment: Payment;
  verification: {
    verified: boolean;
    networkFound: boolean;
    ledger: number | null;
    reason?: string;
  };
}

export interface PaymentReceipt {
  receiptId: string;
  receiptNumber: string;
  paymentId: string;
  workspace: {
    id: string;
    name: string;
  };
  invoice: {
    id: string;
    invoiceNumber: string | null;
    invoiceDate: string | null;
    dueDate: string | null;
    description: string | null;
    currency: string;
    assetCode: string;
    status: string;
  };
  vendor: {
    id: string | null;
    name: string | null;
    email: string | null;
    walletAddress: string;
    isApproved: boolean;
  };
  amount: string;
  asset: string;
  assetIssuer: string;
  sourceWallet: string;
  destination: string;
  network: string;
  networkPassphrase: string;
  transactionHash: string | null;
  ledger: number | null;
  feeCharged: string | null;
  confirmedAt: string | null;
  verifiedAt: string | null;
  verificationStatus: ReceiptVerificationStatus;
  verificationLabel: string;
  isConfirmed: boolean;
  failureReason: string | null;
  generatedAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  workspaceId: string;
  actorId: string | null;
  actor: ActorSummary | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface AuditListResponse {
  items: AuditEvent[];
  pagination: AuditPagination;
}

export interface InvoiceTraceabilityHistory {
  invoice: Invoice & {
    policyStatus: PolicyDecision | null;
    policyReason: string | null;
    version: number;
    creator: ActorSummary;
  };
  vendor: {
    id: string;
    name: string;
    email: string | null;
    walletAddress: string;
    isApproved: boolean;
    approvedBy: string | null;
    approvedAt: string | null;
    createdAt: string;
  } | null;
  extractions: Array<{
    id: string;
    extractionStatus: string;
    extractionMethod: string | null;
    provider: string;
    model: string | null;
    warnings: unknown;
    errorMessage: string | null;
    createdAt: string;
  }>;
  policyEvaluations: Array<{
    id: string;
    policyId: string;
    policyVersion: number;
    decision: PolicyDecision;
    reasonCodes: unknown;
    explanations: unknown;
    policySnapshot: unknown;
    invoiceAmount: string | null;
    invoiceStatusBefore: InvoiceStatus;
    invoiceStatusAfter: InvoiceStatus;
    evaluatedAt: string;
    evaluator: ActorSummary | null;
  }>;
  approvalRequests: Array<{
    id: string;
    status: ApprovalStatus;
    policyEvaluationId: string | null;
    policyVersion: number;
    requiredApprovals: number;
    reason: string | null;
    requestedBy: string;
    requester: ActorSummary;
    approverId: string | null;
    approver: ActorSummary | null;
    decidedAt: string | null;
    createdAt: string;
    decisions: ApprovalDecision[];
  }>;
  payments: Array<{
    id: string;
    status: PaymentStatus;
    amount: string;
    asset: string;
    assetIssuer: string;
    network: string;
    sourceWallet: string;
    destination: string;
    idempotencyKey: string;
    approvalRequestId: string | null;
    policyEvaluationId: string | null;
    policyVersion: number;
    preparedTxHash: string | null;
    transactionHash: string | null;
    ledger: number | null;
    failureReason: string | null;
    receiptData: unknown;
    expiresAt: string | null;
    preparedAt: string;
    submittedAt: string | null;
    confirmedAt: string | null;
    createdAt: string;
    initiator: ActorSummary;
    receipt: {
      id: string;
      receiptNumber: string;
      verificationStatus: ReceiptVerificationStatus;
      transactionHash: string | null;
      ledger: number | null;
      confirmedAt: string | null;
      createdAt: string;
    } | null;
  }>;
  auditEvents: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorId: string | null;
    actor: ActorSummary | null;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }>;
  traceabilityChain: {
    invoiceId: string;
    latestExtractionId: string | null;
    latestPolicyEvaluationId: string | null;
    latestApprovalRequestId: string | null;
    latestPaymentId: string | null;
    latestTransactionHash: string | null;
    latestReceiptId: string | null;
    latestReceiptNumber: string | null;
    isPaymentConfirmed: boolean;
  };
}
