import { PaymentStatus } from '@prisma/client';
import { ConflictError } from '../../utils/errors.js';

const ALLOWED_PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  [PaymentStatus.PREPARED]: [
    PaymentStatus.SUBMISSION_PENDING,
    PaymentStatus.EXPIRED,
    PaymentStatus.FAILED,
  ],
  [PaymentStatus.SUBMISSION_PENDING]: [
    PaymentStatus.SUBMITTED,
    PaymentStatus.CONFIRMED,
    PaymentStatus.FAILED,
    PaymentStatus.RECONCILIATION_REQUIRED,
  ],
  [PaymentStatus.SUBMITTED]: [
    PaymentStatus.CONFIRMED,
    PaymentStatus.FAILED,
    PaymentStatus.RECONCILIATION_REQUIRED,
    PaymentStatus.EXPIRED,
  ],
  [PaymentStatus.RECONCILIATION_REQUIRED]: [PaymentStatus.CONFIRMED, PaymentStatus.FAILED],
  [PaymentStatus.CONFIRMED]: [],
  [PaymentStatus.FAILED]: [],
  [PaymentStatus.EXPIRED]: [],
};

export function isValidPaymentTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return ALLOWED_PAYMENT_TRANSITIONS[from].includes(to);
}

export function assertValidPaymentTransition(from: PaymentStatus, to: PaymentStatus): void {
  if (!isValidPaymentTransition(from, to)) {
    throw new ConflictError(
      `Invalid payment state transition from '${from}' to '${to}'`,
      'INVALID_PAYMENT_STATE_TRANSITION',
      { from, to },
    );
  }
}
