import type {
  ApprovalStatus,
  InvoiceStatus,
  PaymentStatus,
  PolicyDecision,
  ReceiptVerificationStatus,
} from '@prisma/client';
import { prisma } from '../../config/database.js';
import { NotFoundError } from '../../utils/errors.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { toInvoiceDto, type InvoiceDto } from './invoices.service.js';

export interface InvoiceHistoryActor {
  id: string;
  name: string;
  email: string;
}

export interface InvoiceTraceabilityHistoryDto {
  invoice: InvoiceDto & {
    policyStatus: PolicyDecision | null;
    policyReason: string | null;
    version: number;
    creator: InvoiceHistoryActor;
  };
  vendor: {
    id: string;
    name: string;
    email: string | null;
    walletAddress: string;
    isApproved: boolean;
    approvedBy: string | null;
    approvedAt: Date | null;
    createdAt: Date;
  } | null;
  extractions: Array<{
    id: string;
    extractionStatus: string;
    extractionMethod: string | null;
    provider: string;
    model: string | null;
    warnings: unknown;
    errorMessage: string | null;
    createdAt: Date;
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
    evaluatedAt: Date;
    evaluator: InvoiceHistoryActor | null;
  }>;
  approvalRequests: Array<{
    id: string;
    status: ApprovalStatus;
    policyEvaluationId: string | null;
    policyVersion: number;
    requiredApprovals: number;
    reason: string | null;
    requestedBy: string;
    requester: InvoiceHistoryActor;
    approverId: string | null;
    approver: InvoiceHistoryActor | null;
    decidedAt: Date | null;
    createdAt: Date;
    decisions: Array<{
      id: string;
      decision: ApprovalStatus;
      reason: string | null;
      decidedAt: Date;
      approver: InvoiceHistoryActor;
    }>;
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
    expiresAt: Date | null;
    preparedAt: Date;
    submittedAt: Date | null;
    confirmedAt: Date | null;
    createdAt: Date;
    initiator: InvoiceHistoryActor;
    receipt: {
      id: string;
      receiptNumber: string;
      verificationStatus: ReceiptVerificationStatus;
      transactionHash: string | null;
      ledger: number | null;
      confirmedAt: Date | null;
      createdAt: Date;
    } | null;
  }>;
  auditEvents: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorId: string | null;
    actor: InvoiceHistoryActor | null;
    metadata: unknown;
    createdAt: Date;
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

export async function getInvoiceTraceabilityHistory(
  workspaceId: string,
  invoiceId: string,
): Promise<InvoiceTraceabilityHistoryDto> {
  const record = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      workspaceId,
    },
    include: {
      creator: {
        select: { id: true, name: true, email: true },
      },
      vendor: {
        select: {
          id: true,
          name: true,
          email: true,
          walletAddress: true,
          isApproved: true,
          approvedBy: true,
          approvedAt: true,
          createdAt: true,
        },
      },
      extractions: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          extractionStatus: true,
          extractionMethod: true,
          provider: true,
          model: true,
          warnings: true,
          errorMessage: true,
          createdAt: true,
        },
      },
      policyEvaluations: {
        orderBy: [{ evaluatedAt: 'asc' }, { id: 'asc' }],
        include: {
          evaluator: {
            select: { id: true, name: true, email: true },
          },
        },
      },
      approvalRequests: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          requester: {
            select: { id: true, name: true, email: true },
          },
          approver: {
            select: { id: true, name: true, email: true },
          },
          decisions: {
            orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
            include: {
              approver: {
                select: { id: true, name: true, email: true },
              },
            },
          },
        },
      },
      payments: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          initiator: {
            select: { id: true, name: true, email: true },
          },
          receipt: {
            select: {
              id: true,
              receiptNumber: true,
              verificationStatus: true,
              transactionHash: true,
              ledger: true,
              confirmedAt: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (!record) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  const evaluationIds = record.policyEvaluations.map((e) => e.id);
  const approvalRequestIds = record.approvalRequests.map((a) => a.id);
  const paymentIds = record.payments.map((p) => p.id);
  const receiptIds = record.payments
    .map((p) => p.receipt?.id)
    .filter((id): id is string => typeof id === 'string');

  const entityFilters: Array<{ entityType: string; entityId: { in: string[] } | string }> = [
    { entityType: 'Invoice', entityId: record.id },
  ];
  if (evaluationIds.length > 0) {
    entityFilters.push({ entityType: 'PolicyEvaluation', entityId: { in: evaluationIds } });
  }
  if (approvalRequestIds.length > 0) {
    entityFilters.push({ entityType: 'ApprovalRequest', entityId: { in: approvalRequestIds } });
  }
  if (paymentIds.length > 0) {
    entityFilters.push({ entityType: 'Payment', entityId: { in: paymentIds } });
  }
  if (receiptIds.length > 0) {
    entityFilters.push({ entityType: 'PaymentReceipt', entityId: { in: receiptIds } });
  }

  const auditEvents = await prisma.auditEvent.findMany({
    where: {
      workspaceId,
      OR: entityFilters,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      actorId: true,
      metadata: true,
      createdAt: true,
      actor: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  const baseInvoice = toInvoiceDto({
    id: record.id,
    workspaceId: record.workspaceId,
    vendorId: record.vendorId,
    createdBy: record.createdBy,
    invoiceNumber: record.invoiceNumber,
    vendorName: record.vendorName,
    invoiceDate: record.invoiceDate,
    dueDate: record.dueDate,
    description: record.description,
    amount: record.amount,
    currency: record.currency,
    assetCode: record.assetCode,
    destinationWallet: record.destinationWallet,
    invoiceFingerprint: record.invoiceFingerprint,
    fileUrl: record.fileUrl,
    fileMimeType: record.fileMimeType,
    fileOriginalName: record.fileOriginalName,
    fileSizeBytes: record.fileSizeBytes,
    lineItems: record.lineItems,
    status: record.status,
    policyStatus: record.policyStatus,
    policyReason: record.policyReason,
    version: record.version,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    vendor: record.vendor
      ? {
          id: record.vendor.id,
          name: record.vendor.name,
          walletAddress: record.vendor.walletAddress,
          isApproved: record.vendor.isApproved,
        }
      : null,
  });

  const latestExtraction = record.extractions.at(-1) ?? null;
  const latestEvaluation = record.policyEvaluations.at(-1) ?? null;
  const latestApproval = record.approvalRequests.at(-1) ?? null;
  const latestPayment =
    record.payments.find((p) => p.status === 'CONFIRMED') ?? record.payments.at(-1) ?? null;

  return {
    invoice: {
      ...baseInvoice,
      policyStatus: record.policyStatus,
      policyReason: record.policyReason,
      version: record.version,
      creator: record.creator,
    },
    vendor: record.vendor,
    extractions: record.extractions,
    policyEvaluations: record.policyEvaluations.map((ev) => ({
      id: ev.id,
      policyId: ev.policyId,
      policyVersion: ev.policyVersion,
      decision: ev.decision,
      reasonCodes: ev.reasonCodes,
      explanations: ev.explanations,
      policySnapshot: ev.policySnapshot,
      invoiceAmount:
        ev.invoiceAmount !== null
          ? formatBaseUnitsToDecimal(parseAmountToBaseUnits(ev.invoiceAmount.toString()), true)
          : null,
      invoiceStatusBefore: ev.invoiceStatusBefore,
      invoiceStatusAfter: ev.invoiceStatusAfter,
      evaluatedAt: ev.evaluatedAt,
      evaluator: ev.evaluator,
    })),
    approvalRequests: record.approvalRequests.map((req) => ({
      id: req.id,
      status: req.status,
      policyEvaluationId: req.policyEvaluationId,
      policyVersion: req.policyVersion,
      requiredApprovals: req.requiredApprovals,
      reason: req.reason,
      requestedBy: req.requestedBy,
      requester: req.requester,
      approverId: req.approverId,
      approver: req.approver,
      decidedAt: req.decidedAt,
      createdAt: req.createdAt,
      decisions: req.decisions.map((d) => ({
        id: d.id,
        decision: d.decision,
        reason: d.reason,
        decidedAt: d.decidedAt,
        approver: d.approver,
      })),
    })),
    payments: record.payments.map((p) => ({
      id: p.id,
      status: p.status,
      amount: formatBaseUnitsToDecimal(parseAmountToBaseUnits(p.amount.toString()), true),
      asset: p.asset,
      assetIssuer: p.assetIssuer,
      network: p.network,
      sourceWallet: p.sourceWallet,
      destination: p.destination,
      idempotencyKey: p.idempotencyKey,
      approvalRequestId: p.approvalRequestId,
      policyEvaluationId: p.policyEvaluationId,
      policyVersion: p.policyVersion,
      preparedTxHash: p.preparedTxHash,
      transactionHash: p.transactionHash,
      ledger: p.ledger,
      failureReason: p.failureReason,
      receiptData: p.receiptData,
      expiresAt: p.expiresAt,
      preparedAt: p.preparedAt,
      submittedAt: p.submittedAt,
      confirmedAt: p.confirmedAt,
      createdAt: p.createdAt,
      initiator: p.initiator,
      receipt: p.receipt,
    })),
    auditEvents,
    traceabilityChain: {
      invoiceId: record.id,
      latestExtractionId: latestExtraction?.id ?? null,
      latestPolicyEvaluationId: latestEvaluation?.id ?? null,
      latestApprovalRequestId: latestApproval?.id ?? null,
      latestPaymentId: latestPayment?.id ?? null,
      latestTransactionHash: latestPayment?.transactionHash ?? null,
      latestReceiptId: latestPayment?.receipt?.id ?? null,
      latestReceiptNumber: latestPayment?.receipt?.receiptNumber ?? null,
      isPaymentConfirmed: latestPayment?.status === 'CONFIRMED',
    },
  };
}
