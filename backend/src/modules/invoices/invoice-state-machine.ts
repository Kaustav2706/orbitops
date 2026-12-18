import { InvoiceStatus } from '@prisma/client';
import { ConflictError } from '../../utils/errors.js';

const ALLOWED_TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  [InvoiceStatus.DRAFT]: [
    InvoiceStatus.DRAFT,
    InvoiceStatus.EXTRACTED,
    InvoiceStatus.NEEDS_CORRECTION,
    InvoiceStatus.BLOCKED,
    InvoiceStatus.READY_FOR_APPROVAL,
  ],
  [InvoiceStatus.EXTRACTED]: [
    InvoiceStatus.EXTRACTED,
    InvoiceStatus.DRAFT,
    InvoiceStatus.NEEDS_CORRECTION,
    InvoiceStatus.BLOCKED,
    InvoiceStatus.READY_FOR_APPROVAL,
  ],
  [InvoiceStatus.NEEDS_CORRECTION]: [
    InvoiceStatus.NEEDS_CORRECTION,
    InvoiceStatus.DRAFT,
    InvoiceStatus.EXTRACTED,
    InvoiceStatus.BLOCKED,
    InvoiceStatus.READY_FOR_APPROVAL,
  ],
  [InvoiceStatus.BLOCKED]: [
    InvoiceStatus.BLOCKED,
    InvoiceStatus.DRAFT,
    InvoiceStatus.NEEDS_CORRECTION,
    InvoiceStatus.READY_FOR_APPROVAL,
  ],
  [InvoiceStatus.READY_FOR_APPROVAL]: [
    InvoiceStatus.READY_FOR_APPROVAL,
    InvoiceStatus.PENDING_APPROVAL,
    InvoiceStatus.BLOCKED,
    InvoiceStatus.NEEDS_CORRECTION,
    InvoiceStatus.DRAFT,
  ],
  [InvoiceStatus.PENDING_APPROVAL]: [
    InvoiceStatus.PENDING_APPROVAL,
    InvoiceStatus.APPROVED,
    InvoiceStatus.REJECTED,
    InvoiceStatus.BLOCKED,
    InvoiceStatus.NEEDS_CORRECTION,
  ],
  [InvoiceStatus.APPROVED]: [InvoiceStatus.PAYMENT_PREPARED, InvoiceStatus.BLOCKED],
  [InvoiceStatus.REJECTED]: [],
  [InvoiceStatus.PAYMENT_PREPARED]: [
    InvoiceStatus.SUBMITTED,
    InvoiceStatus.FAILED,
    InvoiceStatus.APPROVED,
  ],
  [InvoiceStatus.SUBMITTED]: [
    InvoiceStatus.CONFIRMED,
    InvoiceStatus.FAILED,
    InvoiceStatus.RECONCILIATION_REQUIRED,
  ],
  [InvoiceStatus.RECONCILIATION_REQUIRED]: [InvoiceStatus.CONFIRMED, InvoiceStatus.FAILED],
  [InvoiceStatus.FAILED]: [InvoiceStatus.APPROVED, InvoiceStatus.RECONCILIATION_REQUIRED],
  [InvoiceStatus.CONFIRMED]: [],
};

export function isValidInvoiceTransition(from: InvoiceStatus, to: InvoiceStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertValidInvoiceTransition(from: InvoiceStatus, to: InvoiceStatus): void {
  if (!isValidInvoiceTransition(from, to)) {
    throw new ConflictError(
      `Invalid invoice state transition from '${from}' to '${to}'`,
      'INVALID_STATE_TRANSITION',
      { from, to },
    );
  }
}
