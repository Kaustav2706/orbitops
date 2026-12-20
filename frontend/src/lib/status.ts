import type {
  ApprovalStatus,
  InvoiceStatus,
  PaymentStatus,
  PolicyDecision,
  ReceiptVerificationStatus,
  WorkspaceRole,
} from '../types/api';

export type BadgeTone = 'sage' | 'ochre' | 'crimson' | 'slate' | 'terracotta' | 'neutral';

export const INVOICE_STATUS_META: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  EXTRACTED: { label: 'In Review', tone: 'slate' },
  NEEDS_CORRECTION: { label: 'Needs Correction', tone: 'ochre' },
  BLOCKED: { label: 'Policy Blocked', tone: 'crimson' },
  READY_FOR_APPROVAL: { label: 'Ready to Submit', tone: 'slate' },
  PENDING_APPROVAL: { label: 'Pending Approval', tone: 'ochre' },
  APPROVED: { label: 'Approved', tone: 'sage' },
  REJECTED: { label: 'Rejected', tone: 'crimson' },
  PAYMENT_PREPARED: { label: 'Awaiting Signature', tone: 'terracotta' },
  SUBMITTED: { label: 'Submitted (Unconfirmed)', tone: 'ochre' },
  CONFIRMED: { label: 'Settled', tone: 'sage' },
  FAILED: { label: 'Failed', tone: 'crimson' },
  RECONCILIATION_REQUIRED: { label: 'Reconciling', tone: 'ochre' },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  PREPARED: { label: 'Prepared XDR', tone: 'terracotta' },
  SUBMISSION_PENDING: { label: 'Submitting', tone: 'ochre' },
  SUBMITTED: { label: 'Submitted (Awaiting Ledger)', tone: 'ochre' },
  CONFIRMED: { label: 'Confirmed & Settled', tone: 'sage' },
  FAILED: { label: 'Failed', tone: 'crimson' },
  RECONCILIATION_REQUIRED: { label: 'Reconciliation Required', tone: 'ochre' },
  EXPIRED: { label: 'Expired', tone: 'crimson' },
};

export const POLICY_DECISION_META: Record<PolicyDecision, { label: string; tone: BadgeTone }> = {
  ALLOWED: { label: 'PASSED', tone: 'sage' },
  NEEDS_APPROVAL: { label: 'APPROVAL REQ', tone: 'ochre' },
  BLOCKED: { label: 'BLOCKED', tone: 'crimson' },
};

export const APPROVAL_STATUS_META: Record<ApprovalStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Pending', tone: 'ochre' },
  APPROVED: { label: 'Approved', tone: 'sage' },
  REJECTED: { label: 'Rejected', tone: 'crimson' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

export const RECEIPT_STATUS_META: Record<
  ReceiptVerificationStatus,
  { label: string; tone: BadgeTone }
> = {
  PENDING: { label: 'PENDING', tone: 'ochre' },
  SUBMITTED: { label: 'UNCONFIRMED / SUBMITTED', tone: 'ochre' },
  CONFIRMED: { label: 'SETTLED / FINAL', tone: 'sage' },
  FAILED: { label: 'FAILED', tone: 'crimson' },
  EXPIRED: { label: 'EXPIRED', tone: 'crimson' },
  RECONCILIATION_REQUIRED: { label: 'RECONCILING', tone: 'ochre' },
};

export const ROLE_META: Record<WorkspaceRole, { label: string; tone: BadgeTone }> = {
  ADMIN: { label: 'Admin', tone: 'terracotta' },
  APPROVER: { label: 'Approver', tone: 'sage' },
  REQUESTER: { label: 'Requester', tone: 'slate' },
  VIEWER: { label: 'Viewer', tone: 'neutral' },
};

export const EDITABLE_INVOICE_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  'DRAFT',
  'EXTRACTED',
  'NEEDS_CORRECTION',
  'BLOCKED',
  'READY_FOR_APPROVAL',
]);

export function canEditInvoices(role: WorkspaceRole | null): boolean {
  return role === 'ADMIN' || role === 'REQUESTER';
}

export function canApproveInvoices(role: WorkspaceRole | null): boolean {
  return role === 'ADMIN' || role === 'APPROVER';
}

export function canExecutePayments(role: WorkspaceRole | null): boolean {
  return role === 'ADMIN' || role === 'APPROVER';
}

export function canViewAudit(role: WorkspaceRole | null): boolean {
  return role === 'ADMIN' || role === 'APPROVER';
}

export function canManageWorkspace(role: WorkspaceRole | null): boolean {
  return role === 'ADMIN';
}
