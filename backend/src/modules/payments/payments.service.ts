import {
  ApprovalStatus,
  InvoiceStatus,
  PaymentStatus,
  PolicyDecision,
  Prisma,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../../config/database.js';
import { stellarConfig } from '../../config/stellar.config.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { isValidStellarPublicKey } from '../../utils/stellar-address.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { assertValidInvoiceTransition } from '../invoices/invoice-state-machine.js';
import { runDeterministicPolicyCheck } from '../policies/policies.service.js';
import { stellarGateway } from '../stellar/stellar.client.js';
import type { StellarGateway } from '../stellar/stellar.types.js';
import { buildUnsignedUsdcPaymentTx } from '../stellar/transaction-builder.js';
import {
  verifyConfirmedLedgerTransaction,
  verifySignedTransactionIntent,
} from '../stellar/transaction-verifier.js';
import { assertValidPaymentTransition } from './payment-state-machine.js';
import type {
  ListPaymentsQuery,
  PreparePaymentInput,
  SubmitPaymentInput,
} from './payments.schemas.js';

const ALLOWED_PAYMENT_ROLES: ReadonlySet<WorkspaceRole> = new Set([
  WorkspaceRole.ADMIN,
  WorkspaceRole.APPROVER,
]);

export interface PaymentDto {
  id: string;
  workspaceId: string;
  invoiceId: string;
  approvalRequestId: string | null;
  policyEvaluationId: string | null;
  policyVersion: number;
  initiatedBy: string;
  idempotencyKey: string;
  network: string;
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
  receiptData: unknown;
  expiresAt: Date | null;
  preparedAt: Date;
  submittedAt: Date | null;
  confirmedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PreparePaymentResult {
  payment: PaymentDto;
  idempotentReplay: boolean;
}

export interface VerifyPaymentResult {
  payment: PaymentDto;
  verification: {
    verified: boolean;
    networkFound: boolean;
    ledger: number | null;
    reason?: string;
  };
}

function toPaymentDto(record: Prisma.PaymentGetPayload<Record<string, never>>): PaymentDto {
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    invoiceId: record.invoiceId,
    approvalRequestId: record.approvalRequestId,
    policyEvaluationId: record.policyEvaluationId,
    policyVersion: record.policyVersion,
    initiatedBy: record.initiatedBy,
    idempotencyKey: record.idempotencyKey,
    network: record.network,
    networkPassphrase: stellarConfig.networkPassphrase,
    asset: record.asset,
    assetIssuer: record.assetIssuer,
    amount: formatBaseUnitsToDecimal(parseAmountToBaseUnits(record.amount.toString()), true),
    sourceWallet: record.sourceWallet,
    destination: record.destination,
    sequenceNumber: record.sequenceNumber,
    maxFeeBaseUnits: record.maxFeeBaseUnits,
    unsignedXdr: record.unsignedXdr,
    preparedTxHash: record.preparedTxHash,
    transactionHash: record.transactionHash,
    status: record.status,
    ledger: record.ledger,
    failureReason: record.failureReason,
    receiptData: record.receiptData,
    expiresAt: record.expiresAt,
    preparedAt: record.preparedAt,
    submittedAt: record.submittedAt,
    confirmedAt: record.confirmedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function listPayments(
  workspaceId: string,
  query: ListPaymentsQuery,
): Promise<PaymentDto[]> {
  const where: Prisma.PaymentWhereInput = { workspaceId };
  if (query.invoiceId !== undefined) where.invoiceId = query.invoiceId;
  if (query.status !== undefined) where.status = query.status;

  const rows = await prisma.payment.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  return rows.map(toPaymentDto);
}

export async function getPaymentById(workspaceId: string, paymentId: string): Promise<PaymentDto> {
  const row = await prisma.payment.findFirst({
    where: { id: paymentId, workspaceId },
  });
  if (!row) {
    throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
  }
  return toPaymentDto(row);
}

export async function prepareInvoicePayment(
  workspaceId: string,
  invoiceId: string,
  actorId: string,
  actorRole: WorkspaceRole,
  input: PreparePaymentInput,
  gateway: StellarGateway = stellarGateway,
): Promise<PreparePaymentResult> {
  if (!ALLOWED_PAYMENT_ROLES.has(actorRole)) {
    await recordAuditEvent(prisma, {
      workspaceId,
      actorId,
      action: 'PAYMENT_PREPARATION_FAILED',
      entityType: 'Invoice',
      entityId: invoiceId,
      metadata: { reason: `Disallowed role '${actorRole}'` },
    });
    throw new ForbiddenError(
      `Role '${actorRole}' is not permitted to prepare payments`,
      'INSUFFICIENT_ROLE',
    );
  }

  await recordAuditEvent(prisma, {
    workspaceId,
    actorId,
    action: 'PAYMENT_PREPARATION_REQUESTED',
    entityType: 'Invoice',
    entityId: invoiceId,
    metadata: { sourceWallet: input.sourceWallet },
  });

  // 1. Verify eligibility, approval, policy, and idempotency inside DB first.
  const precheck = await prisma.$transaction(async (tx) => {
    if (input.idempotencyKey) {
      const existingByKey = await tx.payment.findUnique({
        where: {
          workspaceId_idempotencyKey: {
            workspaceId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existingByKey) {
        if (
          existingByKey.invoiceId !== invoiceId ||
          existingByKey.sourceWallet !== input.sourceWallet
        ) {
          throw new ConflictError(
            'Idempotency key already used for a different payment request',
            'IDEMPOTENCY_KEY_CONFLICT',
          );
        }
        if (
          existingByKey.status === PaymentStatus.EXPIRED ||
          (existingByKey.status === PaymentStatus.PREPARED &&
            existingByKey.expiresAt !== null &&
            existingByKey.expiresAt.getTime() <= Date.now())
        ) {
          throw new ConflictError(
            'Prepared payment for this idempotency key has expired; supply a new idempotencyKey',
            'PAYMENT_EXPIRED',
          );
        }
        return { replay: toPaymentDto(existingByKey) };
      }
    }

    const { invoice, policy, evaluation } = await runDeterministicPolicyCheck(
      tx,
      workspaceId,
      invoiceId,
      true,
    );

    if (invoice.status !== InvoiceStatus.APPROVED) {
      throw new ConflictError(
        `Invoice must be in APPROVED status before preparing payment (current: '${invoice.status}')`,
        'INVOICE_NOT_APPROVED',
      );
    }

    if (evaluation.decision !== PolicyDecision.ALLOWED) {
      throw new UnprocessableEntityError(
        'Invoice failed deterministic policy revalidation for payment',
        'POLICY_BLOCKED',
        { reasonCodes: evaluation.reasonCodes },
      );
    }

    const approvedRequest = await tx.approvalRequest.findFirst({
      where: {
        workspaceId,
        invoiceId: invoice.id,
        status: ApprovalStatus.APPROVED,
      },
      orderBy: { decidedAt: 'desc' },
    });

    if (!approvedRequest) {
      throw new ConflictError(
        'No finalized human approval record exists for this invoice',
        'APPROVAL_REQUIRED',
      );
    }

    if (approvedRequest.policyVersion !== policy.version) {
      throw new ConflictError(
        'Workspace policy changed after invoice approval; re-evaluation and re-approval required',
        'STALE_POLICY_EVALUATION',
      );
    }

    if (invoice.assetCode.toUpperCase() !== stellarConfig.usdcAssetCode) {
      throw new BadRequestError(
        `Only ${stellarConfig.usdcAssetCode} payments are supported on Stellar Testnet`,
        'UNSUPPORTED_ASSET',
      );
    }

    const activePayment = await tx.payment.findFirst({
      where: {
        workspaceId,
        invoiceId: invoice.id,
        status: {
          in: [
            PaymentStatus.PREPARED,
            PaymentStatus.SUBMISSION_PENDING,
            PaymentStatus.SUBMITTED,
            PaymentStatus.CONFIRMED,
            PaymentStatus.RECONCILIATION_REQUIRED,
          ],
        },
      },
    });

    if (activePayment) {
      throw new ConflictError(
        `Invoice already has a payment in status '${activePayment.status}'`,
        'CONFLICTING_PAYMENT_EXISTS',
        { existingPaymentId: activePayment.id },
      );
    }

    if (!invoice.vendor || !invoice.vendor.isApproved) {
      throw new UnprocessableEntityError('Vendor is not approved', 'VENDOR_NOT_APPROVED');
    }
    if (
      !invoice.destinationWallet ||
      !isValidStellarPublicKey(invoice.destinationWallet) ||
      invoice.destinationWallet !== invoice.vendor.walletAddress
    ) {
      throw new UnprocessableEntityError(
        'Destination wallet does not match approved vendor Stellar wallet',
        'DESTINATION_WALLET_MISMATCH',
      );
    }
    if (invoice.amount === null) {
      throw new BadRequestError('Invoice amount is missing', 'INVALID_AMOUNT');
    }

    const amountBaseUnits = parseAmountToBaseUnits(invoice.amount.toString());
    const idempotencyKey =
      input.idempotencyKey ?? `pay-${invoice.id}-v${invoice.version.toString()}`;

    return {
      replay: null,
      invoice,
      approvedRequest,
      policy,
      amountBaseUnits,
      destinationWallet: invoice.destinationWallet,
      idempotencyKey,
    };
  });

  if (precheck.replay) {
    return {
      payment: precheck.replay,
      idempotentReplay: true,
    };
  }

  // 2. Live Stellar Testnet asset, trustline, balance, and fee verification
  await gateway.verifyConfiguredUsdcAsset();

  const [sourceAccount, destinationAccount, feeBaseUnits] = await Promise.all([
    gateway.loadAccountSnapshot(input.sourceWallet),
    gateway.loadAccountSnapshot(precheck.destinationWallet),
    gateway.fetchSuggestedFeeBaseUnits(),
  ]);

  if (!sourceAccount.exists) {
    throw new UnprocessableEntityError(
      'Source Stellar Testnet account does not exist; fund it via Friendbot first',
      'SOURCE_ACCOUNT_NOT_FOUND',
    );
  }
  if (sourceAccount.xlmAvailableForFeeBaseUnits < BigInt(feeBaseUnits)) {
    throw new UnprocessableEntityError(
      'Source Stellar account lacks sufficient XLM above reserve to cover network fees',
      'INSUFFICIENT_XLM_FOR_FEES',
    );
  }
  if (!sourceAccount.usdcTrustline.exists || !sourceAccount.usdcTrustline.isAuthorized) {
    throw new UnprocessableEntityError(
      'Source Stellar account does not have an authorized Testnet USDC trustline',
      'SOURCE_USDC_TRUSTLINE_MISSING',
    );
  }
  if (sourceAccount.usdcTrustline.availableToSendBaseUnits < precheck.amountBaseUnits) {
    throw new UnprocessableEntityError(
      'Source Stellar account has insufficient Testnet USDC balance',
      'INSUFFICIENT_USDC_BALANCE',
    );
  }

  if (!destinationAccount.exists) {
    throw new UnprocessableEntityError(
      'Destination vendor Stellar Testnet account does not exist',
      'DESTINATION_ACCOUNT_NOT_FOUND',
    );
  }
  if (!destinationAccount.usdcTrustline.exists || !destinationAccount.usdcTrustline.isAuthorized) {
    throw new UnprocessableEntityError(
      'Destination vendor account does not have an authorized Testnet USDC trustline',
      'MISSING_DESTINATION_TRUSTLINE',
    );
  }
  if (destinationAccount.usdcTrustline.availableToReceiveBaseUnits < precheck.amountBaseUnits) {
    throw new UnprocessableEntityError(
      'Destination vendor USDC trustline limit cannot receive this amount',
      'DESTINATION_TRUSTLINE_LIMIT_EXCEEDED',
    );
  }

  // 3. Construct unsigned Stellar USDC payment transaction
  const builtTx = buildUnsignedUsdcPaymentTx({
    sourcePublicKey: input.sourceWallet,
    sourceSequence: sourceAccount.sequenceNumber,
    destinationPublicKey: precheck.destinationWallet,
    amountBaseUnits: precheck.amountBaseUnits,
    feeBaseUnits,
  });

  // 4. Atomically transition Invoice -> PAYMENT_PREPARED and store Payment intent
  try {
    const created = await prisma.$transaction(async (tx) => {
      assertValidInvoiceTransition(precheck.invoice.status, InvoiceStatus.PAYMENT_PREPARED);

      const updatedInvoice = await tx.invoice.updateMany({
        where: {
          id: precheck.invoice.id,
          workspaceId,
          status: InvoiceStatus.APPROVED,
          version: precheck.invoice.version,
        },
        data: {
          status: InvoiceStatus.PAYMENT_PREPARED,
          version: { increment: 1 },
        },
      });

      if (updatedInvoice.count === 0) {
        throw new ConflictError(
          'Concurrent payment preparation already in progress for this invoice',
          'CONCURRENT_PAYMENT_PREPARATION',
        );
      }

      const payment = await tx.payment.create({
        data: {
          workspaceId,
          invoiceId: precheck.invoice.id,
          approvalRequestId: precheck.approvedRequest.id,
          policyEvaluationId: precheck.approvedRequest.policyEvaluationId,
          policyVersion: precheck.policy.version,
          initiatedBy: actorId,
          idempotencyKey: precheck.idempotencyKey,
          network: stellarConfig.network,
          asset: stellarConfig.usdcAssetCode,
          assetIssuer: stellarConfig.usdcIssuer,
          amount: new Prisma.Decimal(formatBaseUnitsToDecimal(precheck.amountBaseUnits)),
          sourceWallet: input.sourceWallet,
          destination: precheck.destinationWallet,
          sequenceNumber: builtTx.sequenceNumber,
          maxFeeBaseUnits: builtTx.maxFeeBaseUnits,
          unsignedXdr: builtTx.unsignedXdr,
          preparedTxHash: builtTx.preparedTxHash,
          status: PaymentStatus.PREPARED,
          expiresAt: builtTx.expiresAt,
        },
      });

      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'PAYMENT_PREPARED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: {
          invoiceId: precheck.invoice.id,
          amount: formatBaseUnitsToDecimal(precheck.amountBaseUnits, true),
          asset: stellarConfig.usdcAssetCode,
          network: stellarConfig.network,
          preparedTxHash: builtTx.preparedTxHash,
          expiresAt: builtTx.expiresAt.toISOString(),
        },
      });

      return payment;
    });

    return {
      payment: toPaymentDto(created),
      idempotentReplay: false,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrent = await prisma.payment.findUnique({
        where: {
          workspaceId_idempotencyKey: {
            workspaceId,
            idempotencyKey: precheck.idempotencyKey,
          },
        },
      });
      if (concurrent && concurrent.invoiceId === invoiceId) {
        return {
          payment: toPaymentDto(concurrent),
          idempotentReplay: true,
        };
      }
    }
    throw error;
  }
}

export async function submitPreparedPayment(
  workspaceId: string,
  paymentId: string,
  actorId: string,
  actorRole: WorkspaceRole,
  input: SubmitPaymentInput,
  gateway: StellarGateway = stellarGateway,
): Promise<PaymentDto> {
  if (!ALLOWED_PAYMENT_ROLES.has(actorRole)) {
    await recordAuditEvent(prisma, {
      workspaceId,
      actorId,
      action: 'PAYMENT_UNAUTHORIZED_ATTEMPT',
      entityType: 'Payment',
      entityId: paymentId,
      metadata: { reason: `Disallowed role '${actorRole}' attempted submission` },
    });
    throw new ForbiddenError(
      `Role '${actorRole}' is not permitted to submit payments`,
      'INSUFFICIENT_ROLE',
    );
  }

  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, workspaceId },
    include: {
      invoice: {
        include: {
          vendor: { select: { isApproved: true, walletAddress: true } },
        },
      },
    },
  });

  if (!payment) {
    throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
  }

  await recordAuditEvent(prisma, {
    workspaceId,
    actorId,
    action: 'PAYMENT_SIGNED_XDR_RECEIVED',
    entityType: 'Payment',
    entityId: payment.id,
    metadata: { invoiceId: payment.invoiceId },
  });

  if (payment.status !== PaymentStatus.PREPARED) {
    await recordAuditEvent(prisma, {
      workspaceId,
      actorId,
      action: 'PAYMENT_DUPLICATE_SUBMISSION_REJECTED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: { currentStatus: payment.status },
    });
    throw new ConflictError(
      `Payment cannot be submitted in status '${payment.status}'`,
      'DUPLICATE_PAYMENT_SUBMISSION',
    );
  }

  if (payment.expiresAt && payment.expiresAt.getTime() <= Date.now()) {
    await prisma.$transaction(async (tx) => {
      assertValidPaymentTransition(payment.status, PaymentStatus.EXPIRED);
      await tx.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PREPARED, version: payment.version },
        data: {
          status: PaymentStatus.EXPIRED,
          failureReason: 'Prepared payment expired before wallet submission',
          version: { increment: 1 },
        },
      });
      if (payment.invoice.status === InvoiceStatus.PAYMENT_PREPARED) {
        assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.APPROVED);
        await tx.invoice.updateMany({
          where: {
            id: payment.invoiceId,
            status: InvoiceStatus.PAYMENT_PREPARED,
            version: payment.invoice.version,
          },
          data: { status: InvoiceStatus.APPROVED, version: { increment: 1 } },
        });
      }
      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'PAYMENT_EXPIRED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: { invoiceId: payment.invoiceId },
      });
    });
    throw new ConflictError('Prepared payment transaction has expired', 'PAYMENT_EXPIRED');
  }

  if (
    payment.invoice.status !== InvoiceStatus.PAYMENT_PREPARED ||
    !payment.invoice.vendor?.isApproved ||
    payment.invoice.vendor.walletAddress !== payment.destination
  ) {
    throw new ConflictError(
      'Invoice or vendor approval state changed; prepare a fresh payment',
      'PAYMENT_PRECONDITION_FAILED',
    );
  }

  if (
    !payment.sequenceNumber ||
    !payment.maxFeeBaseUnits ||
    !payment.preparedTxHash ||
    !payment.expiresAt
  ) {
    throw new ConflictError('Prepared payment metadata is incomplete', 'INVALID_PAYMENT_STATE');
  }

  // Load live signers/thresholds and validate signed XDR against persisted payment intent.
  const sourceAccount = await gateway.loadAccountSnapshot(payment.sourceWallet);
  if (!sourceAccount.exists) {
    throw new UnprocessableEntityError(
      'Source Stellar account no longer exists on Testnet',
      'SOURCE_ACCOUNT_NOT_FOUND',
    );
  }

  try {
    verifySignedTransactionIntent({
      signedXdr: input.signedXdr,
      intent: {
        sourceWallet: payment.sourceWallet,
        destination: payment.destination,
        asset: payment.asset,
        assetIssuer: payment.assetIssuer,
        amountBaseUnits: parseAmountToBaseUnits(payment.amount.toString()),
        sequenceNumber: payment.sequenceNumber,
        maxFeeBaseUnits: payment.maxFeeBaseUnits,
        preparedTxHash: payment.preparedTxHash,
        expiresAt: payment.expiresAt,
      },
      sourceSigners: sourceAccount.signers,
      sourceThresholds: sourceAccount.thresholds,
    });
  } catch (err) {
    const reasonCode = err instanceof BadRequestError ? err.code : 'TRANSACTION_VALIDATION_FAILED';
    const isTamper =
      reasonCode.includes('TAMPERED') ||
      reasonCode.includes('MISMATCH') ||
      reasonCode.includes('UNEXPECTED') ||
      reasonCode === 'FEE_BOUND_EXCEEDED';

    await recordAuditEvent(prisma, {
      workspaceId,
      actorId,
      action: isTamper ? 'PAYMENT_TAMPERING_DETECTED' : 'PAYMENT_VALIDATION_FAILED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: {
        invoiceId: payment.invoiceId,
        reasonCode,
      },
    });
    throw err;
  }

  // Acquire exclusive SUBMISSION_PENDING lock in PostgreSQL before broadcasting to Stellar Testnet.
  const lockedVersion = await prisma.$transaction(async (tx) => {
    assertValidPaymentTransition(PaymentStatus.PREPARED, PaymentStatus.SUBMISSION_PENDING);
    const lockRes = await tx.payment.updateMany({
      where: {
        id: payment.id,
        workspaceId,
        status: PaymentStatus.PREPARED,
        version: payment.version,
      },
      data: {
        status: PaymentStatus.SUBMISSION_PENDING,
        version: { increment: 1 },
      },
    });
    if (lockRes.count === 0) {
      throw new ConflictError(
        'Concurrent payment submission already in progress',
        'DUPLICATE_PAYMENT_SUBMISSION',
      );
    }
    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action: 'PAYMENT_SUBMISSION_INITIATED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: { invoiceId: payment.invoiceId, preparedTxHash: payment.preparedTxHash },
    });
    return payment.version + 1;
  });

  const submitOutcome = await gateway.submitSignedTransaction(input.signedXdr);

  if (submitOutcome.outcome === 'SUBMITTED') {
    const submitted = await prisma.$transaction(async (tx) => {
      assertValidPaymentTransition(PaymentStatus.SUBMISSION_PENDING, PaymentStatus.SUBMITTED);
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.SUBMITTED,
          transactionHash: submitOutcome.hash,
          ledger: submitOutcome.ledger,
          submittedAt: new Date(),
          version: { increment: 1 },
        },
      });
      assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.SUBMITTED);
      const invUpdate = await tx.invoice.updateMany({
        where: { id: payment.invoiceId, workspaceId, status: payment.invoice.status },
        data: { status: InvoiceStatus.SUBMITTED, version: { increment: 1 } },
      });
      if (invUpdate.count === 0) {
        throw new ConflictError('Invoice status changed concurrently during payment submission', 'CONFLICT');
      }
      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'PAYMENT_SUBMITTED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: {
          invoiceId: payment.invoiceId,
          transactionHash: submitOutcome.hash,
          ledger: submitOutcome.ledger,
        },
      });
      return updated;
    });
    return toPaymentDto(submitted);
  }

  if (submitOutcome.outcome === 'REJECTED') {
    await prisma.$transaction(async (tx) => {
      assertValidPaymentTransition(PaymentStatus.SUBMISSION_PENDING, PaymentStatus.FAILED);
      await tx.payment.updateMany({
        where: { id: payment.id, version: lockedVersion },
        data: {
          status: PaymentStatus.FAILED,
          failureReason: `${submitOutcome.code}: ${submitOutcome.message}`,
          version: { increment: 1 },
        },
      });
      assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.APPROVED);
      await tx.invoice.updateMany({
        where: { id: payment.invoiceId, workspaceId, status: InvoiceStatus.PAYMENT_PREPARED },
        data: { status: InvoiceStatus.APPROVED, version: { increment: 1 } },
      });
      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'PAYMENT_FAILED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: {
          invoiceId: payment.invoiceId,
          code: submitOutcome.code,
          resultCodes: submitOutcome.resultCodes,
        },
      });
    });
    throw new UnprocessableEntityError(submitOutcome.message, submitOutcome.code, {
      paymentId: payment.id,
      resultCodes: submitOutcome.resultCodes,
    });
  }

  // Ambiguous timeout: check actual Stellar network before deciding state; NEVER mark confirmed blindly.
  const reconciled = await gateway.verifyTransactionOnLedger(payment.preparedTxHash);
  if (reconciled.found && reconciled.successful) {
    const ledgerCheck = verifyConfirmedLedgerTransaction({
      ledgerTx: reconciled,
      expected: {
        sourceWallet: payment.sourceWallet,
        destination: payment.destination,
        asset: payment.asset,
        assetIssuer: payment.assetIssuer,
        amountBaseUnits: parseAmountToBaseUnits(payment.amount.toString()),
      },
    });
    if (ledgerCheck.verified) {
      const confirmed = await prisma.$transaction(async (tx) => {
        assertValidPaymentTransition(PaymentStatus.SUBMISSION_PENDING, PaymentStatus.CONFIRMED);
        const now = new Date();
        const updated = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.CONFIRMED,
            transactionHash: reconciled.hash,
            ledger: reconciled.ledger,
            submittedAt: now,
            confirmedAt: reconciled.createdAt ? new Date(reconciled.createdAt) : now,
            receiptData: {
              network: stellarConfig.network,
              transactionHash: reconciled.hash,
              ledger: reconciled.ledger,
              feeCharged: reconciled.feeCharged,
              verifiedAt: now.toISOString(),
            },
            version: { increment: 1 },
          },
        });
        await tx.invoice.updateMany({
          where: { id: payment.invoiceId, workspaceId, status: payment.invoice.status },
          data: { status: InvoiceStatus.CONFIRMED, version: { increment: 1 } },
        });
        await recordAuditEvent(tx, {
          workspaceId,
          actorId,
          action: 'PAYMENT_CONFIRMED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            invoiceId: payment.invoiceId,
            transactionHash: reconciled.hash,
            ledger: reconciled.ledger,
          },
        });
        return updated;
      });
      return toPaymentDto(confirmed);
    }
  }

  const flagged = await prisma.$transaction(async (tx) => {
    assertValidPaymentTransition(
      PaymentStatus.SUBMISSION_PENDING,
      PaymentStatus.RECONCILIATION_REQUIRED,
    );
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.RECONCILIATION_REQUIRED,
        transactionHash: payment.preparedTxHash,
        failureReason: submitOutcome.message,
        submittedAt: new Date(),
        version: { increment: 1 },
      },
    });
    await tx.invoice.updateMany({
      where: { id: payment.invoiceId, workspaceId, status: payment.invoice.status },
      data: { status: InvoiceStatus.RECONCILIATION_REQUIRED, version: { increment: 1 } },
    });
    await recordAuditEvent(tx, {
      workspaceId,
      actorId,
      action: 'PAYMENT_RECONCILIATION_REQUIRED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: {
        invoiceId: payment.invoiceId,
        preparedTxHash: payment.preparedTxHash,
      },
    });
    return updated;
  });

  return toPaymentDto(flagged);
}

export async function verifyPaymentSettlement(
  workspaceId: string,
  paymentId: string,
  actorId?: string | null,
  gateway: StellarGateway = stellarGateway,
): Promise<VerifyPaymentResult> {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, workspaceId },
    include: {
      invoice: { select: { id: true, status: true, version: true } },
    },
  });

  if (!payment) {
    throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
  }

  if (
    payment.status === PaymentStatus.CONFIRMED ||
    payment.status === PaymentStatus.FAILED ||
    payment.status === PaymentStatus.EXPIRED
  ) {
    return {
      payment: toPaymentDto(payment),
      verification: {
        verified: payment.status === PaymentStatus.CONFIRMED,
        networkFound:
          payment.status === PaymentStatus.CONFIRMED || payment.transactionHash !== null,
        ledger: payment.ledger,
        ...(payment.failureReason ? { reason: payment.failureReason } : {}),
      },
    };
  }

  const lookupHash = payment.transactionHash ?? payment.preparedTxHash;
  if (!lookupHash) {
    return {
      payment: toPaymentDto(payment),
      verification: {
        verified: false,
        networkFound: false,
        ledger: null,
        reason: 'Payment has not been submitted to Stellar Testnet yet',
      },
    };
  }

  const ledgerTx = await gateway.verifyTransactionOnLedger(lookupHash);

  if (!ledgerTx.found) {
    const pastExpiry =
      payment.expiresAt !== null && Date.now() > payment.expiresAt.getTime() + 30_000;

    if (pastExpiry && payment.status === PaymentStatus.PREPARED) {
      const expired = await prisma.$transaction(async (tx) => {
        assertValidPaymentTransition(payment.status, PaymentStatus.EXPIRED);
        const updated = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.EXPIRED,
            failureReason: 'Prepared payment expired without settlement',
            version: { increment: 1 },
          },
        });
        if (payment.invoice.status === InvoiceStatus.PAYMENT_PREPARED) {
          assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.APPROVED);
          await tx.invoice.updateMany({
            where: { id: payment.invoiceId, workspaceId, status: InvoiceStatus.PAYMENT_PREPARED },
            data: { status: InvoiceStatus.APPROVED, version: { increment: 1 } },
          });
        }
        await recordAuditEvent(tx, {
          workspaceId,
          actorId: actorId ?? null,
          action: 'PAYMENT_EXPIRED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: { invoiceId: payment.invoiceId },
        });
        return updated;
      });
      return {
        payment: toPaymentDto(expired),
        verification: {
          verified: false,
          networkFound: false,
          ledger: null,
          reason: 'Transaction expired before inclusion on Stellar Testnet',
        },
      };
    }

    return {
      payment: toPaymentDto(payment),
      verification: {
        verified: false,
        networkFound: false,
        ledger: null,
        reason: 'Transaction not yet observed on Stellar Testnet',
      },
    };
  }

  if (!ledgerTx.successful) {
    const failed = await prisma.$transaction(async (tx) => {
      assertValidPaymentTransition(payment.status, PaymentStatus.FAILED);
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          transactionHash: ledgerTx.hash,
          ledger: ledgerTx.ledger,
          failureReason: 'Transaction recorded as failed on Stellar ledger',
          version: { increment: 1 },
        },
      });
      assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.FAILED);
      await tx.invoice.updateMany({
        where: { id: payment.invoiceId, workspaceId, status: payment.invoice.status },
        data: { status: InvoiceStatus.FAILED, version: { increment: 1 } },
      });
      await recordAuditEvent(tx, {
        workspaceId,
        actorId: actorId ?? null,
        action: 'PAYMENT_FAILED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: { invoiceId: payment.invoiceId, transactionHash: ledgerTx.hash },
      });
      return updated;
    });
    return {
      payment: toPaymentDto(failed),
      verification: {
        verified: false,
        networkFound: true,
        ledger: ledgerTx.ledger,
        reason: 'Transaction failed on Stellar ledger',
      },
    };
  }

  const intentMatch = verifyConfirmedLedgerTransaction({
    ledgerTx,
    expected: {
      sourceWallet: payment.sourceWallet,
      destination: payment.destination,
      asset: payment.asset,
      assetIssuer: payment.assetIssuer,
      amountBaseUnits: parseAmountToBaseUnits(payment.amount.toString()),
    },
  });

  if (!intentMatch.verified) {
    const flagged = await prisma.$transaction(async (tx) => {
      if (payment.status !== PaymentStatus.RECONCILIATION_REQUIRED) {
        assertValidPaymentTransition(payment.status, PaymentStatus.RECONCILIATION_REQUIRED);
      }
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.RECONCILIATION_REQUIRED,
          transactionHash: ledgerTx.hash,
          ledger: ledgerTx.ledger,
          failureReason: intentMatch.reason ?? 'On-chain transaction did not match payment intent',
          version: { increment: 1 },
        },
      });
      if (payment.invoice.status !== InvoiceStatus.RECONCILIATION_REQUIRED) {
        assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.RECONCILIATION_REQUIRED);
        await tx.invoice.updateMany({
          where: { id: payment.invoiceId, workspaceId, status: payment.invoice.status },
          data: { status: InvoiceStatus.RECONCILIATION_REQUIRED, version: { increment: 1 } },
        });
      }
      await recordAuditEvent(tx, {
        workspaceId,
        actorId: actorId ?? null,
        action: 'PAYMENT_RECONCILIATION_REQUIRED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: {
          invoiceId: payment.invoiceId,
          transactionHash: ledgerTx.hash,
          reason: intentMatch.reason,
        },
      });
      return updated;
    });
    return {
      payment: toPaymentDto(flagged),
      verification: {
        verified: false,
        networkFound: true,
        ledger: ledgerTx.ledger,
        ...(intentMatch.reason ? { reason: intentMatch.reason } : {}),
      },
    };
  }

  const confirmed = await prisma.$transaction(async (tx) => {
    assertValidPaymentTransition(payment.status, PaymentStatus.CONFIRMED);
    const now = new Date();
    const updated = await tx.payment.updateMany({
      where: {
        id: payment.id,
        workspaceId,
        version: payment.version,
      },
      data: {
        status: PaymentStatus.CONFIRMED,
        transactionHash: ledgerTx.hash,
        ledger: ledgerTx.ledger,
        confirmedAt: ledgerTx.createdAt ? new Date(ledgerTx.createdAt) : now,
        receiptData: {
          network: stellarConfig.network,
          transactionHash: ledgerTx.hash,
          ledger: ledgerTx.ledger,
          feeCharged: ledgerTx.feeCharged,
          sourceAccount: ledgerTx.sourceAccount,
          destination: payment.destination,
          asset: payment.asset,
          assetIssuer: payment.assetIssuer,
          amount: formatBaseUnitsToDecimal(parseAmountToBaseUnits(payment.amount.toString()), true),
          verifiedAt: now.toISOString(),
        },
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ConflictError('Payment was modified concurrently during confirmation', 'CONFLICT');
    }

    assertValidInvoiceTransition(payment.invoice.status, InvoiceStatus.CONFIRMED);
    const invConfirmed = await tx.invoice.updateMany({
      where: { id: payment.invoiceId, workspaceId, status: payment.invoice.status },
      data: { status: InvoiceStatus.CONFIRMED, version: { increment: 1 } },
    });
    if (invConfirmed.count === 0) {
      throw new ConflictError('Invoice status changed concurrently during confirmation', 'CONFLICT');
    }

    await recordAuditEvent(tx, {
      workspaceId,
      actorId: actorId ?? null,
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: {
        invoiceId: payment.invoiceId,
        transactionHash: ledgerTx.hash,
        ledger: ledgerTx.ledger,
      },
    });

    return tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
  });

  return {
    payment: toPaymentDto(confirmed),
    verification: {
      verified: true,
      networkFound: true,
      ledger: ledgerTx.ledger,
    },
  };
}
