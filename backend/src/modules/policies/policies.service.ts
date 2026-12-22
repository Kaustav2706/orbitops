import { InvoiceStatus, PolicyDecision, Prisma, WorkspaceRole } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { assertValidInvoiceTransition } from '../invoices/invoice-state-machine.js';
import type { UpdateWorkspacePolicyInput } from './policies.schemas.js';
import {
  evaluateInvoicePolicyPure,
  type EvaluateInvoicePolicyInput,
  type PolicyEvaluationResult,
} from './policy-evaluator.js';

export interface WorkspacePolicyDto {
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
  createdAt: Date;
  updatedAt: Date;
}

export interface PolicyEvaluationRecordDto {
  id: string;
  workspaceId: string;
  invoiceId: string;
  policyId: string;
  policyVersion: number;
  evaluatedBy: string | null;
  decision: PolicyDecision;
  reasonCodes: unknown;
  explanations: unknown;
  policySnapshot: unknown;
  invoiceAmount: string | null;
  invoiceStatusBefore: InvoiceStatus;
  invoiceStatusAfter: InvoiceStatus;
  evaluatedAt: Date;
  isStale?: boolean;
}

function parseJsonStringArray(raw: Prisma.JsonValue | null): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toUpperCase())
    .filter((s) => s.length > 0);
}

export function toWorkspacePolicyDto(
  record: Prisma.WorkspacePolicyGetPayload<Record<string, never>>,
): WorkspacePolicyDto {
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    autoApproveLimit: formatBaseUnitsToDecimal(
      parseAmountToBaseUnits(record.autoApproveLimit.toString()),
      true,
    ),
    maxSinglePaymentLimit: formatBaseUnitsToDecimal(
      parseAmountToBaseUnits(record.maxSinglePaymentLimit.toString()),
      true,
    ),
    requireApprovalAbove: formatBaseUnitsToDecimal(
      parseAmountToBaseUnits(record.requireApprovalAbove.toString()),
      true,
    ),
    allowSelfApproval: record.allowSelfApproval,
    requireApprovedVendor: record.requireApprovedVendor,
    requireCompleteExtraction: record.requireCompleteExtraction,
    minApprovers: record.minApprovers,
    allowedCurrencies: parseJsonStringArray(record.allowedCurrencies),
    allowedAssetCodes: parseJsonStringArray(record.allowedAssetCodes),
    version: record.version,
    updatedBy: record.updatedBy,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function ensureWorkspacePolicy(
  db: Prisma.TransactionClient | typeof prisma,
  workspaceId: string,
): Promise<Prisma.WorkspacePolicyGetPayload<Record<string, never>>> {
  const existing = await db.workspacePolicy.findUnique({
    where: { workspaceId },
  });
  if (existing) {
    return existing;
  }

  return db.workspacePolicy.create({
    data: { workspaceId },
  });
}

export async function getWorkspacePolicy(workspaceId: string): Promise<WorkspacePolicyDto> {
  const policy = await ensureWorkspacePolicy(prisma, workspaceId);
  return toWorkspacePolicyDto(policy);
}

export async function upsertWorkspacePolicy(
  workspaceId: string,
  actorId: string,
  actorRole: WorkspaceRole,
  input: UpdateWorkspacePolicyInput,
): Promise<WorkspacePolicyDto> {
  if (actorRole !== WorkspaceRole.ADMIN) {
    throw new ForbiddenError(
      'Only workspace ADMIN can configure spending policies',
      'INSUFFICIENT_ROLE',
    );
  }

  const maxLimitDec = new Prisma.Decimal(
    formatBaseUnitsToDecimal(parseAmountToBaseUnits(input.maxSinglePaymentLimit)),
  );
  const approvalAboveDec = new Prisma.Decimal(
    formatBaseUnitsToDecimal(parseAmountToBaseUnits(input.requireApprovalAbove)),
  );
  const autoLimitDec = new Prisma.Decimal(
    formatBaseUnitsToDecimal(parseAmountToBaseUnits(input.autoApproveLimit)),
  );

  return prisma.$transaction(async (tx) => {
    const existing = await tx.workspacePolicy.findUnique({
      where: { workspaceId },
    });

    const allowedCurrenciesData =
      input.allowedCurrencies === undefined
        ? (existing?.allowedCurrencies ?? Prisma.JsonNull)
        : input.allowedCurrencies === null
          ? Prisma.JsonNull
          : input.allowedCurrencies;

    const allowedAssetCodesData =
      input.allowedAssetCodes === undefined
        ? (existing?.allowedAssetCodes ?? Prisma.JsonNull)
        : input.allowedAssetCodes === null
          ? Prisma.JsonNull
          : input.allowedAssetCodes;

    if (!existing) {
      const created = await tx.workspacePolicy.create({
        data: {
          workspaceId,
          maxSinglePaymentLimit: maxLimitDec,
          requireApprovalAbove: approvalAboveDec,
          autoApproveLimit: autoLimitDec,
          allowSelfApproval: input.allowSelfApproval,
          requireApprovedVendor: input.requireApprovedVendor,
          requireCompleteExtraction: input.requireCompleteExtraction,
          minApprovers: input.minApprovers,
          allowedCurrencies: allowedCurrenciesData,
          allowedAssetCodes: allowedAssetCodesData,
          version: 1,
          updatedBy: actorId,
        },
      });

      const dto = toWorkspacePolicyDto(created);
      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'POLICY_CREATED',
        entityType: 'WorkspacePolicy',
        entityId: created.id,
        metadata: {
          version: dto.version,
          maxSinglePaymentLimit: dto.maxSinglePaymentLimit,
          requireApprovalAbove: dto.requireApprovalAbove,
          autoApproveLimit: dto.autoApproveLimit,
          allowSelfApproval: dto.allowSelfApproval,
          requireApprovedVendor: dto.requireApprovedVendor,
          minApprovers: dto.minApprovers,
        },
      });
      return dto;
    }

    const updated = await tx.workspacePolicy.update({
      where: { id: existing.id },
      data: {
        maxSinglePaymentLimit: maxLimitDec,
        requireApprovalAbove: approvalAboveDec,
        autoApproveLimit: autoLimitDec,
        allowSelfApproval: input.allowSelfApproval,
        requireApprovedVendor: input.requireApprovedVendor,
        requireCompleteExtraction: input.requireCompleteExtraction,
        minApprovers: input.minApprovers,
        allowedCurrencies: allowedCurrenciesData,
        allowedAssetCodes: allowedAssetCodesData,
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });

    const dto = toWorkspacePolicyDto(updated);
    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action: 'POLICY_UPDATED',
      entityType: 'WorkspacePolicy',
      entityId: updated.id,
      metadata: {
        previousVersion: existing.version,
        newVersion: dto.version,
        maxSinglePaymentLimit: dto.maxSinglePaymentLimit,
        requireApprovalAbove: dto.requireApprovalAbove,
        autoApproveLimit: dto.autoApproveLimit,
        allowSelfApproval: dto.allowSelfApproval,
        requireApprovedVendor: dto.requireApprovedVendor,
        minApprovers: dto.minApprovers,
      },
    });

    return dto;
  });
}

export async function runDeterministicPolicyCheck(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  invoiceId: string,
  hasSatisfiedApproval = false,
): Promise<{
  invoice: Prisma.InvoiceGetPayload<{
    include: {
      vendor: {
        select: { id: true; workspaceId: true; name: true; walletAddress: true; isApproved: true };
      };
    };
  }>;
  policy: Prisma.WorkspacePolicyGetPayload<Record<string, never>>;
  evaluation: PolicyEvaluationResult;
}> {
  const invoice = await tx.invoice.findFirst({
    where: { id: invoiceId, workspaceId },
    include: {
      vendor: {
        select: {
          id: true,
          workspaceId: true,
          name: true,
          walletAddress: true,
          isApproved: true,
        },
      },
    },
  });

  if (!invoice) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  const policy = await ensureWorkspacePolicy(tx, workspaceId);

  let hasDuplicate = false;
  if (invoice.invoiceFingerprint) {
    const dup = await tx.invoice.findFirst({
      where: {
        workspaceId,
        invoiceFingerprint: invoice.invoiceFingerprint,
        id: { not: invoice.id },
      },
      select: { id: true },
    });
    hasDuplicate = dup !== null;
  }

  const latestExtractionRecord = await tx.invoiceExtraction.findFirst({
    where: { invoiceId: invoice.id },
    orderBy: { createdAt: 'desc' },
    select: {
      extractionStatus: true,
      warnings: true,
      createdAt: true,
    },
  });

  const amountBaseUnits =
    invoice.amount !== null ? parseAmountToBaseUnits(invoice.amount.toString()) : null;

  const evalInput: EvaluateInvoicePolicyInput = {
    invoice: {
      id: invoice.id,
      workspaceId: invoice.workspaceId,
      status: invoice.status,
      vendorId: invoice.vendorId,
      vendorName: invoice.vendorName,
      invoiceNumber: invoice.invoiceNumber,
      amountBaseUnits,
      currency: invoice.currency,
      assetCode: invoice.assetCode,
      destinationWallet: invoice.destinationWallet,
    },
    vendor: invoice.vendor,
    hasDuplicate,
    latestExtraction: latestExtractionRecord
      ? {
          extractionStatus: latestExtractionRecord.extractionStatus,
          warnings: Array.isArray(latestExtractionRecord.warnings)
            ? latestExtractionRecord.warnings.map(String)
            : [],
          manuallyCorrectedAfterExtraction:
            invoice.status === InvoiceStatus.DRAFT &&
            invoice.updatedAt.getTime() > latestExtractionRecord.createdAt.getTime(),
        }
      : null,
    policy: {
      id: policy.id,
      workspaceId: policy.workspaceId,
      version: policy.version,
      maxSinglePaymentLimitBaseUnits: parseAmountToBaseUnits(
        policy.maxSinglePaymentLimit.toString(),
      ),
      requireApprovalAboveBaseUnits: parseAmountToBaseUnits(policy.requireApprovalAbove.toString()),
      autoApproveLimitBaseUnits: parseAmountToBaseUnits(policy.autoApproveLimit.toString()),
      allowSelfApproval: policy.allowSelfApproval,
      requireApprovedVendor: policy.requireApprovedVendor,
      requireCompleteExtraction: policy.requireCompleteExtraction,
      minApprovers: policy.minApprovers,
      allowedCurrencies: parseJsonStringArray(policy.allowedCurrencies),
      allowedAssetCodes: parseJsonStringArray(policy.allowedAssetCodes),
    },
    hasSatisfiedApproval,
  };

  return {
    invoice,
    policy,
    evaluation: evaluateInvoicePolicyPure(evalInput),
  };
}

export async function evaluateInvoiceByPolicy(
  workspaceId: string,
  invoiceId: string,
  actorId: string,
): Promise<PolicyEvaluationRecordDto> {
  return prisma.$transaction(async (tx) => {
    const { invoice, policy, evaluation } = await runDeterministicPolicyCheck(
      tx,
      workspaceId,
      invoiceId,
      false,
    );

    let nextStatus: InvoiceStatus;
    if (evaluation.decision === PolicyDecision.BLOCKED) {
      nextStatus = evaluation.requiresCorrection
        ? InvoiceStatus.NEEDS_CORRECTION
        : InvoiceStatus.BLOCKED;
    } else if (invoice.status === InvoiceStatus.PENDING_APPROVAL) {
      nextStatus = InvoiceStatus.PENDING_APPROVAL;
    } else if (invoice.status === InvoiceStatus.APPROVED) {
      nextStatus = InvoiceStatus.APPROVED;
    } else {
      nextStatus = InvoiceStatus.READY_FOR_APPROVAL;
    }

    assertValidInvoiceTransition(invoice.status, nextStatus);

    const summaryReason = evaluation.explanations
      .filter((e) => e.outcome !== 'PASS')
      .map((e) => e.message)
      .join('; ');

    const updated = await tx.invoice.updateMany({
      where: {
        id: invoice.id,
        workspaceId,
        version: invoice.version,
      },
      data: {
        status: nextStatus,
        policyStatus: evaluation.decision,
        policyReason: summaryReason || 'All deterministic policy checks passed',
        version: { increment: 1 },
      },
    });

    if (updated.count === 0) {
      throw new ConflictError(
        'Invoice was modified concurrently during policy evaluation',
        'CONCURRENT_INVOICE_MODIFICATION',
      );
    }

    const updatedInvoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      select: { updatedAt: true },
    });

    const record = await tx.policyEvaluation.create({
      data: {
        workspaceId,
        invoiceId: invoice.id,
        policyId: policy.id,
        policyVersion: policy.version,
        evaluatedBy: actorId,
        decision: evaluation.decision,
        reasonCodes: evaluation.reasonCodes,
        explanations: evaluation.explanations as unknown as Prisma.InputJsonValue,
        policySnapshot: evaluation.policySnapshot as unknown as Prisma.InputJsonValue,
        invoiceAmount: invoice.amount,
        invoiceStatusBefore: invoice.status,
        invoiceStatusAfter: nextStatus,
        // Match invoice.updatedAt from this transaction so immediate reads never report a false stale evaluation.
        evaluatedAt: updatedInvoice.updatedAt,
      },
    });

    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action:
        evaluation.decision === PolicyDecision.BLOCKED ? 'INVOICE_BLOCKED' : 'POLICY_EVALUATED',
      entityType: 'Invoice',
      entityId: invoice.id,
      metadata: {
        policyEvaluationId: record.id,
        policyVersion: policy.version,
        decision: evaluation.decision,
        reasonCodes: evaluation.reasonCodes,
        statusBefore: invoice.status,
        statusAfter: nextStatus,
      },
    });

    return {
      id: record.id,
      workspaceId: record.workspaceId,
      invoiceId: record.invoiceId,
      policyId: record.policyId,
      policyVersion: record.policyVersion,
      evaluatedBy: record.evaluatedBy,
      decision: record.decision,
      reasonCodes: record.reasonCodes,
      explanations: record.explanations,
      policySnapshot: record.policySnapshot,
      invoiceAmount: record.invoiceAmount
        ? formatBaseUnitsToDecimal(parseAmountToBaseUnits(record.invoiceAmount.toString()), true)
        : null,
      invoiceStatusBefore: record.invoiceStatusBefore,
      invoiceStatusAfter: record.invoiceStatusAfter,
      evaluatedAt: record.evaluatedAt,
      isStale: false,
    };
  });
}

const POST_EVALUATION_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  InvoiceStatus.PENDING_APPROVAL,
  InvoiceStatus.APPROVED,
  InvoiceStatus.PAYMENT_PREPARED,
  InvoiceStatus.SUBMITTED,
  InvoiceStatus.RECONCILIATION_REQUIRED,
  InvoiceStatus.CONFIRMED,
]);

export async function getLatestInvoiceEvaluation(
  workspaceId: string,
  invoiceId: string,
): Promise<PolicyEvaluationRecordDto | null> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, workspaceId },
    select: { id: true, status: true, updatedAt: true },
  });

  if (!invoice) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  const latest = await prisma.policyEvaluation.findFirst({
    where: { workspaceId, invoiceId: invoice.id },
    orderBy: { evaluatedAt: 'desc' },
  });

  if (!latest) {
    return null;
  }

  const currentPolicy = await ensureWorkspacePolicy(prisma, workspaceId);
  const policyChanged = currentPolicy.version !== latest.policyVersion;
  // Submit/approval/payment transitions bump invoice.updatedAt without editing invoice fields.
  const invoiceEditedAfterEval =
    !POST_EVALUATION_STATUSES.has(invoice.status) &&
    invoice.updatedAt.getTime() > latest.evaluatedAt.getTime();
  const isStale = policyChanged || invoiceEditedAfterEval;

  return {
    id: latest.id,
    workspaceId: latest.workspaceId,
    invoiceId: latest.invoiceId,
    policyId: latest.policyId,
    policyVersion: latest.policyVersion,
    evaluatedBy: latest.evaluatedBy,
    decision: latest.decision,
    reasonCodes: latest.reasonCodes,
    explanations: latest.explanations,
    policySnapshot: latest.policySnapshot,
    invoiceAmount: latest.invoiceAmount
      ? formatBaseUnitsToDecimal(parseAmountToBaseUnits(latest.invoiceAmount.toString()), true)
      : null,
    invoiceStatusBefore: latest.invoiceStatusBefore,
    invoiceStatusAfter: latest.invoiceStatusAfter,
    evaluatedAt: latest.evaluatedAt,
    isStale,
  };
}
