import {
  ApprovalStatus,
  InvoiceStatus,
  PolicyDecision,
  Prisma,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../../config/database.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { assertValidInvoiceTransition } from '../invoices/invoice-state-machine.js';
import { runDeterministicPolicyCheck } from '../policies/policies.service.js';
import type {
  ApproveRequestInput,
  ListApprovalsQuery,
  RejectRequestInput,
} from './approvals.schemas.js';

export interface ApprovalDecisionDto {
  id: string;
  approverId: string;
  decision: ApprovalStatus;
  reason: string | null;
  decidedAt: Date;
  approver: {
    id: string;
    name: string;
    email: string;
  };
}

export interface ApprovalRequestDto {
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
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  requester: {
    id: string;
    name: string;
    email: string;
  };
  approver: {
    id: string;
    name: string;
    email: string;
  } | null;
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
  decisions: ApprovalDecisionDto[];
}

const approvalSelect = {
  id: true,
  workspaceId: true,
  invoiceId: true,
  policyEvaluationId: true,
  policyVersion: true,
  requiredApprovals: true,
  requestedBy: true,
  approverId: true,
  status: true,
  reason: true,
  version: true,
  decidedAt: true,
  createdAt: true,
  updatedAt: true,
  requester: {
    select: { id: true, name: true, email: true },
  },
  approver: {
    select: { id: true, name: true, email: true },
  },
  invoice: {
    select: {
      id: true,
      invoiceNumber: true,
      vendorName: true,
      amount: true,
      currency: true,
      assetCode: true,
      destinationWallet: true,
      status: true,
    },
  },
  decisions: {
    orderBy: { decidedAt: 'asc' },
    select: {
      id: true,
      approverId: true,
      decision: true,
      reason: true,
      decidedAt: true,
      approver: {
        select: { id: true, name: true, email: true },
      },
    },
  },
} satisfies Prisma.ApprovalRequestSelect;

type SelectedApproval = Prisma.ApprovalRequestGetPayload<{ select: typeof approvalSelect }>;

function toApprovalDto(record: SelectedApproval): ApprovalRequestDto {
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    invoiceId: record.invoiceId,
    policyEvaluationId: record.policyEvaluationId,
    policyVersion: record.policyVersion,
    requiredApprovals: record.requiredApprovals,
    requestedBy: record.requestedBy,
    approverId: record.approverId,
    status: record.status,
    reason: record.reason,
    version: record.version,
    decidedAt: record.decidedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    requester: record.requester,
    approver: record.approver,
    invoice: {
      ...record.invoice,
      amount: record.invoice.amount
        ? formatBaseUnitsToDecimal(parseAmountToBaseUnits(record.invoice.amount.toString()), true)
        : null,
    },
    decisions: record.decisions,
  };
}

const ALLOWED_APPROVAL_ROLES: ReadonlySet<WorkspaceRole> = new Set([
  WorkspaceRole.ADMIN,
  WorkspaceRole.APPROVER,
]);

async function recordUnauthorizedApprovalAttempt(
  workspaceId: string,
  actorId: string,
  approvalId: string,
  reason: string,
): Promise<void> {
  await recordAuditEvent(prisma, {
    workspaceId,
    actorId,
    action: 'APPROVAL_UNAUTHORIZED_ATTEMPT',
    entityType: 'ApprovalRequest',
    entityId: approvalId,
    metadata: { reason },
  });
}

export async function submitInvoiceForApproval(
  workspaceId: string,
  invoiceId: string,
  actorId: string,
): Promise<ApprovalRequestDto> {
  const result = await prisma.$transaction(async (tx) => {
    const { invoice, policy, evaluation } = await runDeterministicPolicyCheck(
      tx,
      workspaceId,
      invoiceId,
      false,
    );

    if (invoice.status === InvoiceStatus.PENDING_APPROVAL) {
      throw new ConflictError(
        'An approval request is already pending for this invoice',
        'APPROVAL_ALREADY_PENDING',
      );
    }

    if (
      invoice.status === InvoiceStatus.APPROVED ||
      invoice.status === InvoiceStatus.REJECTED ||
      invoice.status === InvoiceStatus.PAYMENT_PREPARED ||
      invoice.status === InvoiceStatus.SUBMITTED ||
      invoice.status === InvoiceStatus.CONFIRMED
    ) {
      throw new ConflictError(
        `Invoice cannot be submitted for approval in status '${invoice.status}'`,
        'INVALID_STATE_TRANSITION',
      );
    }

    if (evaluation.decision === PolicyDecision.BLOCKED) {
      const blockedStatus = evaluation.requiresCorrection
        ? InvoiceStatus.NEEDS_CORRECTION
        : InvoiceStatus.BLOCKED;

      assertValidInvoiceTransition(invoice.status, blockedStatus);

      const summaryReason = evaluation.explanations
        .filter((e) => e.outcome === 'FAIL')
        .map((e) => e.message)
        .join('; ');

      await tx.invoice.updateMany({
        where: { id: invoice.id, workspaceId, version: invoice.version },
        data: {
          status: blockedStatus,
          policyStatus: PolicyDecision.BLOCKED,
          policyReason: summaryReason,
          version: { increment: 1 },
        },
      });

      await tx.policyEvaluation.create({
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
          invoiceStatusAfter: blockedStatus,
          evaluatedAt: evaluation.evaluatedAt,
        },
      });

      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'INVOICE_BLOCKED',
        entityType: 'Invoice',
        entityId: invoice.id,
        metadata: {
          policyVersion: policy.version,
          reasonCodes: evaluation.reasonCodes,
          statusAfter: blockedStatus,
        },
      });

      return {
        blocked: true as const,
        reasonCodes: evaluation.reasonCodes,
        explanations: evaluation.explanations,
      };
    }

    assertValidInvoiceTransition(invoice.status, InvoiceStatus.PENDING_APPROVAL);

    // Supersede any stale pending approval requests for this invoice before creating a fresh one.
    const superseded = await tx.approvalRequest.updateMany({
      where: {
        workspaceId,
        invoiceId: invoice.id,
        status: ApprovalStatus.PENDING,
      },
      data: {
        status: ApprovalStatus.CANCELLED,
        reason: 'Superseded by a new approval submission',
        decidedAt: new Date(),
        version: { increment: 1 },
      },
    });

    if (superseded.count > 0) {
      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'APPROVAL_SUPERSEDED',
        entityType: 'Invoice',
        entityId: invoice.id,
        metadata: { supersededCount: superseded.count },
      });
    }

    const updatedInvoiceCount = await tx.invoice.updateMany({
      where: {
        id: invoice.id,
        workspaceId,
        version: invoice.version,
      },
      data: {
        status: InvoiceStatus.PENDING_APPROVAL,
        policyStatus: evaluation.decision,
        policyReason: 'Passed deterministic policy checks; awaiting human approval',
        version: { increment: 1 },
      },
    });

    if (updatedInvoiceCount.count === 0) {
      throw new ConflictError(
        'Invoice was modified concurrently during submission',
        'CONCURRENT_INVOICE_MODIFICATION',
      );
    }

    const policyEvalRecord = await tx.policyEvaluation.create({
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
        invoiceStatusAfter: InvoiceStatus.PENDING_APPROVAL,
        evaluatedAt: evaluation.evaluatedAt,
      },
    });

    const createdApproval = await tx.approvalRequest.create({
      data: {
        workspaceId,
        invoiceId: invoice.id,
        policyEvaluationId: policyEvalRecord.id,
        policyVersion: policy.version,
        requiredApprovals: policy.minApprovers,
        requestedBy: actorId,
        status: ApprovalStatus.PENDING,
      },
      select: approvalSelect,
    });

    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action: 'APPROVAL_REQUESTED',
      entityType: 'ApprovalRequest',
      entityId: createdApproval.id,
      metadata: {
        invoiceId: invoice.id,
        policyEvaluationId: policyEvalRecord.id,
        policyVersion: policy.version,
        requiredApprovals: policy.minApprovers,
      },
    });

    return {
      blocked: false as const,
      approval: toApprovalDto(createdApproval),
    };
  });

  if (result.blocked) {
    throw new UnprocessableEntityError(
      'Invoice failed deterministic policy checks and cannot be submitted for approval',
      'POLICY_BLOCKED',
      {
        reasonCodes: result.reasonCodes,
        explanations: result.explanations,
      },
    );
  }

  return result.approval;
}

export async function listPendingApprovals(workspaceId: string): Promise<ApprovalRequestDto[]> {
  const rows = await prisma.approvalRequest.findMany({
    where: {
      workspaceId,
      status: ApprovalStatus.PENDING,
    },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: approvalSelect,
  });
  return rows.map(toApprovalDto);
}

export async function listApprovalHistory(
  workspaceId: string,
  query: ListApprovalsQuery,
): Promise<ApprovalRequestDto[]> {
  const where: Prisma.ApprovalRequestWhereInput = {
    workspaceId,
  };
  if (query.invoiceId !== undefined) {
    where.invoiceId = query.invoiceId;
  }
  if (query.status !== undefined) {
    where.status = query.status;
  }

  const rows = await prisma.approvalRequest.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: approvalSelect,
  });
  return rows.map(toApprovalDto);
}

export async function getApprovalById(
  workspaceId: string,
  approvalId: string,
): Promise<ApprovalRequestDto> {
  const row = await prisma.approvalRequest.findFirst({
    where: {
      id: approvalId,
      workspaceId,
    },
    select: approvalSelect,
  });

  if (!row) {
    throw new NotFoundError('Approval request not found', 'APPROVAL_NOT_FOUND');
  }

  return toApprovalDto(row);
}

export async function approveApprovalRequest(
  workspaceId: string,
  approvalId: string,
  actorId: string,
  actorRole: WorkspaceRole,
  input: ApproveRequestInput,
): Promise<ApprovalRequestDto> {
  if (!ALLOWED_APPROVAL_ROLES.has(actorRole)) {
    await recordUnauthorizedApprovalAttempt(
      workspaceId,
      actorId,
      approvalId,
      `Disallowed role '${actorRole}' attempted approval`,
    );
    throw new ForbiddenError(
      `Role '${actorRole}' is not permitted to approve invoices`,
      'INSUFFICIENT_ROLE',
    );
  }

  const txOutcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.approvalRequest.findFirst({
      where: { id: approvalId, workspaceId },
      include: {
        invoice: {
          select: { id: true, status: true, createdBy: true, version: true, amount: true },
        },
        decisions: {
          select: { approverId: true, decision: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError('Approval request not found', 'APPROVAL_NOT_FOUND');
    }

    const { policy, evaluation } = await runDeterministicPolicyCheck(
      tx,
      workspaceId,
      existing.invoiceId,
      false,
    );

    if (
      !policy.allowSelfApproval &&
      (existing.requestedBy === actorId || existing.invoice.createdBy === actorId)
    ) {
      return {
        outcome: 'FORBIDDEN_SELF_APPROVAL' as const,
      };
    }

    if (existing.status !== ApprovalStatus.PENDING) {
      throw new ConflictError(
        `Approval request is already finalized with status '${existing.status}'`,
        'APPROVAL_ALREADY_DECIDED',
      );
    }

    if (existing.invoice.status !== InvoiceStatus.PENDING_APPROVAL) {
      throw new ConflictError(
        `Invoice is no longer pending approval (current status: '${existing.invoice.status}')`,
        'INVOICE_NOT_PENDING_APPROVAL',
      );
    }

    if (existing.decisions.some((d) => d.approverId === actorId)) {
      throw new ConflictError(
        'You have already recorded a decision on this approval request',
        'DUPLICATE_APPROVAL_DECISION',
      );
    }

    // Stale policy or post-evaluation eligibility failure cannot silently authorize an invoice.
    const policyVersionChanged = policy.version !== existing.policyVersion;
    if (policyVersionChanged || evaluation.decision === PolicyDecision.BLOCKED) {
      const supersededCount = await tx.approvalRequest.updateMany({
        where: {
          id: existing.id,
          workspaceId,
          status: ApprovalStatus.PENDING,
          version: existing.version,
        },
        data: {
          status: ApprovalStatus.CANCELLED,
          reason: policyVersionChanged
            ? `Superseded by workspace policy update (v${existing.policyVersion.toString()} -> v${policy.version.toString()})`
            : 'Cancelled because invoice no longer passes deterministic policy checks',
          decidedAt: new Date(),
          version: { increment: 1 },
        },
      });

      if (supersededCount.count === 0) {
        throw new ConflictError(
          'Approval request was modified concurrently',
          'CONCURRENT_APPROVAL_CONFLICT',
        );
      }

      const nextInvoiceStatus =
        evaluation.decision === PolicyDecision.BLOCKED
          ? evaluation.requiresCorrection
            ? InvoiceStatus.NEEDS_CORRECTION
            : InvoiceStatus.BLOCKED
          : InvoiceStatus.DRAFT;

      assertValidInvoiceTransition(existing.invoice.status, nextInvoiceStatus);

      await tx.invoice.updateMany({
        where: {
          id: existing.invoice.id,
          workspaceId,
          status: InvoiceStatus.PENDING_APPROVAL,
          version: existing.invoice.version,
        },
        data: {
          status: nextInvoiceStatus,
          policyStatus:
            evaluation.decision === PolicyDecision.BLOCKED ? PolicyDecision.BLOCKED : null,
          policyReason: policyVersionChanged
            ? 'Workspace policy changed; re-evaluation required'
            : 'Invoice no longer meets deterministic policy rules',
          version: { increment: 1 },
        },
      });

      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'APPROVAL_SUPERSEDED',
        entityType: 'ApprovalRequest',
        entityId: existing.id,
        metadata: {
          invoiceId: existing.invoice.id,
          previousPolicyVersion: existing.policyVersion,
          currentPolicyVersion: policy.version,
          evaluationDecision: evaluation.decision,
          reasonCodes: evaluation.reasonCodes,
        },
      });

      return {
        outcome: 'STALE_POLICY' as const,
        reasonCodes: evaluation.reasonCodes,
      };
    }

    const now = new Date();
    try {
      await tx.approvalDecision.create({
        data: {
          workspaceId,
          approvalRequestId: existing.id,
          approverId: actorId,
          decision: ApprovalStatus.APPROVED,
          reason: input.reason ?? null,
          decidedAt: now,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError(
          'You have already recorded a decision on this approval request',
          'DUPLICATE_APPROVAL_DECISION',
        );
      }
      throw error;
    }

    const approvedVotes =
      existing.decisions.filter((d) => d.decision === ApprovalStatus.APPROVED).length + 1;

    if (approvedVotes < existing.requiredApprovals) {
      const bumped = await tx.approvalRequest.updateMany({
        where: {
          id: existing.id,
          workspaceId,
          status: ApprovalStatus.PENDING,
          version: existing.version,
        },
        data: {
          version: { increment: 1 },
        },
      });

      if (bumped.count === 0) {
        throw new ConflictError(
          'Approval request was modified concurrently',
          'CONCURRENT_APPROVAL_CONFLICT',
        );
      }

      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'APPROVAL_VOTE_RECORDED',
        entityType: 'ApprovalRequest',
        entityId: existing.id,
        metadata: {
          invoiceId: existing.invoice.id,
          approvedVotes,
          requiredApprovals: existing.requiredApprovals,
        },
      });

      const refreshed = await tx.approvalRequest.findUniqueOrThrow({
        where: { id: existing.id },
        select: approvalSelect,
      });

      return {
        outcome: 'OK' as const,
        approval: toApprovalDto(refreshed),
      };
    }

    assertValidInvoiceTransition(existing.invoice.status, InvoiceStatus.APPROVED);

    const finalizedApproval = await tx.approvalRequest.updateMany({
      where: {
        id: existing.id,
        workspaceId,
        status: ApprovalStatus.PENDING,
        version: existing.version,
      },
      data: {
        status: ApprovalStatus.APPROVED,
        approverId: actorId,
        reason: input.reason ?? null,
        decidedAt: now,
        version: { increment: 1 },
      },
    });

    if (finalizedApproval.count === 0) {
      throw new ConflictError(
        'Concurrent decision already finalized this approval request',
        'CONCURRENT_APPROVAL_CONFLICT',
      );
    }

    const finalizedInvoice = await tx.invoice.updateMany({
      where: {
        id: existing.invoice.id,
        workspaceId,
        status: InvoiceStatus.PENDING_APPROVAL,
        version: existing.invoice.version,
      },
      data: {
        status: InvoiceStatus.APPROVED,
        policyStatus: PolicyDecision.ALLOWED,
        policyReason: 'Approved by authorized workspace approver(s)',
        version: { increment: 1 },
      },
    });

    if (finalizedInvoice.count === 0) {
      throw new ConflictError(
        'Concurrent modification prevented invoice approval',
        'CONCURRENT_APPROVAL_CONFLICT',
      );
    }

    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action: 'APPROVAL_GRANTED',
      entityType: 'ApprovalRequest',
      entityId: existing.id,
      metadata: {
        invoiceId: existing.invoice.id,
        approvedVotes,
        requiredApprovals: existing.requiredApprovals,
        policyVersion: policy.version,
      },
    });

    const refreshed = await tx.approvalRequest.findUniqueOrThrow({
      where: { id: existing.id },
      select: approvalSelect,
    });

    return {
      outcome: 'OK' as const,
      approval: toApprovalDto(refreshed),
    };
  });

  if (txOutcome.outcome === 'FORBIDDEN_SELF_APPROVAL') {
    await recordUnauthorizedApprovalAttempt(
      workspaceId,
      actorId,
      approvalId,
      'Self-approval attempt blocked by workspace policy',
    );
    throw new ForbiddenError(
      'Requesters are prohibited from approving their own invoice requests',
      'SELF_APPROVAL_FORBIDDEN',
    );
  }

  if (txOutcome.outcome === 'STALE_POLICY') {
    throw new ConflictError(
      'Approval request was cancelled because policy or invoice eligibility changed; re-evaluate and resubmit',
      'STALE_POLICY_EVALUATION',
      { reasonCodes: txOutcome.reasonCodes },
    );
  }

  return txOutcome.approval;
}

export async function rejectApprovalRequest(
  workspaceId: string,
  approvalId: string,
  actorId: string,
  actorRole: WorkspaceRole,
  input: RejectRequestInput,
): Promise<ApprovalRequestDto> {
  if (!ALLOWED_APPROVAL_ROLES.has(actorRole)) {
    await recordUnauthorizedApprovalAttempt(
      workspaceId,
      actorId,
      approvalId,
      `Disallowed role '${actorRole}' attempted rejection`,
    );
    throw new ForbiddenError(
      `Role '${actorRole}' is not permitted to reject invoices`,
      'INSUFFICIENT_ROLE',
    );
  }

  const txOutcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.approvalRequest.findFirst({
      where: { id: approvalId, workspaceId },
      include: {
        invoice: {
          select: { id: true, status: true, createdBy: true, version: true },
        },
        decisions: {
          select: { approverId: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError('Approval request not found', 'APPROVAL_NOT_FOUND');
    }

    const policy = await tx.workspacePolicy.findUnique({
      where: { workspaceId },
      select: { allowSelfApproval: true },
    });

    if (
      !(policy?.allowSelfApproval ?? false) &&
      (existing.requestedBy === actorId || existing.invoice.createdBy === actorId)
    ) {
      return { outcome: 'FORBIDDEN_SELF_DECISION' as const };
    }

    if (existing.status !== ApprovalStatus.PENDING) {
      throw new ConflictError(
        `Approval request is already finalized with status '${existing.status}'`,
        'APPROVAL_ALREADY_DECIDED',
      );
    }

    if (existing.invoice.status !== InvoiceStatus.PENDING_APPROVAL) {
      throw new ConflictError(
        `Invoice is no longer pending approval (current status: '${existing.invoice.status}')`,
        'INVOICE_NOT_PENDING_APPROVAL',
      );
    }

    assertValidInvoiceTransition(existing.invoice.status, InvoiceStatus.REJECTED);

    const now = new Date();
    if (!existing.decisions.some((d) => d.approverId === actorId)) {
      await tx.approvalDecision.create({
        data: {
          workspaceId,
          approvalRequestId: existing.id,
          approverId: actorId,
          decision: ApprovalStatus.REJECTED,
          reason: input.reason,
          decidedAt: now,
        },
      });
    }

    const rejectedApproval = await tx.approvalRequest.updateMany({
      where: {
        id: existing.id,
        workspaceId,
        status: ApprovalStatus.PENDING,
        version: existing.version,
      },
      data: {
        status: ApprovalStatus.REJECTED,
        approverId: actorId,
        reason: input.reason,
        decidedAt: now,
        version: { increment: 1 },
      },
    });

    if (rejectedApproval.count === 0) {
      throw new ConflictError(
        'Concurrent decision already finalized this approval request',
        'CONCURRENT_APPROVAL_CONFLICT',
      );
    }

    const rejectedInvoice = await tx.invoice.updateMany({
      where: {
        id: existing.invoice.id,
        workspaceId,
        status: InvoiceStatus.PENDING_APPROVAL,
        version: existing.invoice.version,
      },
      data: {
        status: InvoiceStatus.REJECTED,
        policyReason: `Rejected by approver: ${input.reason}`,
        version: { increment: 1 },
      },
    });

    if (rejectedInvoice.count === 0) {
      throw new ConflictError(
        'Concurrent modification prevented invoice rejection',
        'CONCURRENT_APPROVAL_CONFLICT',
      );
    }

    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action: 'APPROVAL_REJECTED',
      entityType: 'ApprovalRequest',
      entityId: existing.id,
      metadata: {
        invoiceId: existing.invoice.id,
        reason: input.reason,
      },
    });

    const refreshed = await tx.approvalRequest.findUniqueOrThrow({
      where: { id: existing.id },
      select: approvalSelect,
    });

    return {
      outcome: 'OK' as const,
      approval: toApprovalDto(refreshed),
    };
  });

  if (txOutcome.outcome === 'FORBIDDEN_SELF_DECISION') {
    await recordUnauthorizedApprovalAttempt(
      workspaceId,
      actorId,
      approvalId,
      'Self-rejection attempt blocked by workspace policy',
    );
    throw new ForbiddenError(
      'Requesters cannot approve or reject their own invoice requests',
      'SELF_APPROVAL_FORBIDDEN',
    );
  }

  return txOutcome.approval;
}
