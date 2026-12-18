import { PaymentStatus, Prisma, ReceiptVerificationStatus } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { stellarConfig } from '../../config/stellar.config.js';
import { NotFoundError } from '../../utils/errors.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { recordAuditEvent } from '../audit/audit.service.js';

export interface PaymentReceiptDto {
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
  confirmedAt: Date | null;
  verifiedAt: string | null;
  verificationStatus: ReceiptVerificationStatus;
  verificationLabel: string;
  isConfirmed: boolean;
  failureReason: string | null;
  generatedAt: Date;
  updatedAt: Date;
}

export function buildReceiptNumber(paymentId: string): string {
  return `RCPT-${paymentId.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
}

export function resolveReceiptVerificationStatus(payment: {
  status: PaymentStatus;
  transactionHash: string | null;
  confirmedAt: Date | null;
}): ReceiptVerificationStatus {
  // Never mark a receipt CONFIRMED unless payment status, transactionHash, and confirmedAt are all present.
  if (
    payment.status === PaymentStatus.CONFIRMED &&
    payment.transactionHash !== null &&
    payment.confirmedAt !== null
  ) {
    return ReceiptVerificationStatus.CONFIRMED;
  }
  if (payment.status === PaymentStatus.SUBMITTED) {
    return ReceiptVerificationStatus.SUBMITTED;
  }
  if (payment.status === PaymentStatus.FAILED) {
    return ReceiptVerificationStatus.FAILED;
  }
  if (payment.status === PaymentStatus.EXPIRED) {
    return ReceiptVerificationStatus.EXPIRED;
  }
  if (payment.status === PaymentStatus.RECONCILIATION_REQUIRED) {
    return ReceiptVerificationStatus.RECONCILIATION_REQUIRED;
  }
  return ReceiptVerificationStatus.PENDING;
}

export function buildVerificationLabel(status: ReceiptVerificationStatus): string {
  switch (status) {
    case ReceiptVerificationStatus.CONFIRMED:
      return 'Confirmed and verified on Stellar Testnet';
    case ReceiptVerificationStatus.SUBMITTED:
      return 'Unconfirmed — submitted to Stellar Testnet, awaiting ledger confirmation';
    case ReceiptVerificationStatus.FAILED:
      return 'Failed — transaction did not settle on Stellar Testnet';
    case ReceiptVerificationStatus.EXPIRED:
      return 'Expired — transaction time bounds elapsed before settlement';
    case ReceiptVerificationStatus.RECONCILIATION_REQUIRED:
      return 'Unconfirmed — reconciliation required against Stellar ledger';
    case ReceiptVerificationStatus.PENDING:
    default:
      return 'Unconfirmed — awaiting wallet signature or network submission';
  }
}

function readReceiptMetaString(receiptData: unknown, key: string): string | null {
  if (!receiptData || typeof receiptData !== 'object' || Array.isArray(receiptData)) {
    return null;
  }
  const value = (receiptData as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export async function getOrGeneratePaymentReceipt(
  workspaceId: string,
  paymentId: string,
  actorId: string | null,
): Promise<PaymentReceiptDto> {
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      workspaceId,
    },
    include: {
      workspace: {
        select: {
          id: true,
          name: true,
        },
      },
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          invoiceDate: true,
          dueDate: true,
          description: true,
          currency: true,
          assetCode: true,
          status: true,
          vendorName: true,
          vendor: {
            select: {
              id: true,
              name: true,
              email: true,
              walletAddress: true,
              isApproved: true,
            },
          },
        },
      },
    },
  });

  if (!payment) {
    throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
  }

  const verificationStatus = resolveReceiptVerificationStatus({
    status: payment.status,
    transactionHash: payment.transactionHash,
    confirmedAt: payment.confirmedAt,
  });

  const isConfirmed = verificationStatus === ReceiptVerificationStatus.CONFIRMED;
  const amountFormatted = formatBaseUnitsToDecimal(
    parseAmountToBaseUnits(payment.amount.toString()),
    true,
  );
  const receiptNumber = buildReceiptNumber(payment.id);
  const feeCharged = isConfirmed ? readReceiptMetaString(payment.receiptData, 'feeCharged') : null;
  const verifiedAt = isConfirmed ? readReceiptMetaString(payment.receiptData, 'verifiedAt') : null;

  const workspaceDetails = {
    id: payment.workspace.id,
    name: payment.workspace.name,
  };
  const invoiceDetails = {
    id: payment.invoice.id,
    invoiceNumber: payment.invoice.invoiceNumber,
    invoiceDate: payment.invoice.invoiceDate ? payment.invoice.invoiceDate.toISOString() : null,
    dueDate: payment.invoice.dueDate ? payment.invoice.dueDate.toISOString() : null,
    description: payment.invoice.description,
    currency: payment.invoice.currency,
    assetCode: payment.invoice.assetCode,
    status: payment.invoice.status,
  };
  const vendorDetails = {
    id: payment.invoice.vendor?.id ?? null,
    name: payment.invoice.vendor?.name ?? payment.invoice.vendorName ?? null,
    email: payment.invoice.vendor?.email ?? null,
    walletAddress: payment.invoice.vendor?.walletAddress ?? payment.destination,
    isApproved: payment.invoice.vendor?.isApproved ?? false,
  };

  const receiptPayload: Prisma.InputJsonValue = {
    workspace: workspaceDetails,
    invoice: invoiceDetails,
    vendor: vendorDetails,
    stellar: {
      network: payment.network,
      networkPassphrase: stellarConfig.networkPassphrase,
      assetCode: payment.asset,
      assetIssuer: payment.assetIssuer,
      feeCharged,
      verifiedAt,
      isConfirmed,
    },
    failureReason: payment.failureReason,
  };

  const persistOrSyncReceipt = async () => {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.paymentReceipt.findUnique({
        where: { paymentId: payment.id },
      });

      if (!existing) {
        const created = await tx.paymentReceipt.create({
          data: {
            workspaceId,
            paymentId: payment.id,
            invoiceId: payment.invoiceId,
            receiptNumber,
            verificationStatus,
            network: payment.network,
            asset: payment.asset,
            assetIssuer: payment.assetIssuer,
            amount: new Prisma.Decimal(
              formatBaseUnitsToDecimal(parseAmountToBaseUnits(amountFormatted)),
            ),
            sourceWallet: payment.sourceWallet,
            destination: payment.destination,
            transactionHash: payment.transactionHash,
            ledger: payment.ledger,
            confirmedAt: isConfirmed ? payment.confirmedAt : null,
            receiptPayload,
          },
        });

        await recordAuditEvent(tx, {
          workspaceId,
          actorId,
          action: 'PAYMENT_RECEIPT_GENERATED',
          entityType: 'PaymentReceipt',
          entityId: created.id,
          metadata: {
            paymentId: payment.id,
            invoiceId: payment.invoiceId,
            receiptNumber,
            verificationStatus,
            transactionHash: payment.transactionHash,
          },
        });

        return created;
      }

      const needsSync =
        existing.verificationStatus !== verificationStatus ||
        existing.transactionHash !== payment.transactionHash ||
        existing.ledger !== payment.ledger ||
        (existing.confirmedAt?.getTime() ?? null) !==
          ((isConfirmed ? payment.confirmedAt : null)?.getTime() ?? null);

      if (!needsSync) {
        return existing;
      }

      return tx.paymentReceipt.update({
        where: { id: existing.id },
        data: {
          verificationStatus,
          transactionHash: payment.transactionHash,
          ledger: payment.ledger,
          confirmedAt: isConfirmed ? payment.confirmedAt : null,
          receiptPayload,
        },
      });
    });
  };

  let receiptRecord;
  try {
    receiptRecord = await persistOrSyncReceipt();
  } catch (error) {
    // Handle concurrent first-time receipt generation cleanly without error or duplicate records.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      receiptRecord = await prisma.paymentReceipt.findUniqueOrThrow({
        where: { paymentId: payment.id },
      });
    } else {
      throw error;
    }
  }

  return {
    receiptId: receiptRecord.id,
    receiptNumber: receiptRecord.receiptNumber,
    paymentId: receiptRecord.paymentId,
    workspace: workspaceDetails,
    invoice: invoiceDetails,
    vendor: vendorDetails,
    amount: amountFormatted,
    asset: receiptRecord.asset,
    assetIssuer: receiptRecord.assetIssuer,
    sourceWallet: receiptRecord.sourceWallet,
    destination: receiptRecord.destination,
    network: receiptRecord.network,
    networkPassphrase: stellarConfig.networkPassphrase,
    transactionHash: receiptRecord.transactionHash,
    ledger: receiptRecord.ledger,
    feeCharged,
    confirmedAt: receiptRecord.confirmedAt,
    verifiedAt,
    verificationStatus: receiptRecord.verificationStatus,
    verificationLabel: buildVerificationLabel(receiptRecord.verificationStatus),
    isConfirmed: receiptRecord.verificationStatus === ReceiptVerificationStatus.CONFIRMED,
    failureReason: payment.failureReason,
    generatedAt: receiptRecord.createdAt,
    updatedAt: receiptRecord.updatedAt,
  };
}
