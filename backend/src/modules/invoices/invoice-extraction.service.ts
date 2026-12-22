import crypto from 'node:crypto';
import { InvoiceStatus, PolicyDecision, Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import {
  AIExtractionUpstreamError,
  type AIExtractionProvider,
} from '../../services/ai/ai.provider.js';
import { getAIExtractionProvider } from '../../services/ai/invoice-extractor.service.js';
import { readPrivateFile } from '../../services/storage/local-storage.service.js';
import {
  BadGatewayError,
  BadRequestError,
  ConflictError,
  GatewayTimeoutError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { isValidStellarPublicKey } from '../../utils/stellar-address.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { computeInvoiceFingerprint } from './invoice-fingerprint.js';
import {
  EDITABLE_STATUSES,
  invoiceSelect,
  toInvoiceDto,
  type InvoiceDto,
} from './invoices.service.js';

const CONFIDENCE_CORRECTION_THRESHOLD = 0.7;

export interface InvoiceExtractionDto {
  id: string;
  invoiceId: string;
  idempotencyKey: string | null;
  documentSha256: string | null;
  extractionStatus: string;
  extractionMethod: string | null;
  extractedData: unknown;
  confidenceData: unknown;
  warnings: unknown;
  provider: string;
  model: string | null;
  latencyMs: number | null;
  errorMessage: string | null;
  createdAt: Date;
}

export interface ExtractInvoiceResult {
  invoice: InvoiceDto;
  extraction: InvoiceExtractionDto;
  idempotentReplay: boolean;
}

const extractionSelect = {
  id: true,
  invoiceId: true,
  idempotencyKey: true,
  documentSha256: true,
  extractionStatus: true,
  extractionMethod: true,
  extractedData: true,
  confidenceData: true,
  warnings: true,
  provider: true,
  model: true,
  latencyMs: true,
  errorMessage: true,
  createdAt: true,
} satisfies Prisma.InvoiceExtractionSelect;

function parseSafeIsoDate(raw: string | null): Date | null {
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function mapUpstreamFailureToHttpError(
  err: AIExtractionUpstreamError,
  extractionId: string,
): Error {
  const details = {
    extractionId,
    extractionStatus: 'FAILED',
    upstreamCode: err.code,
  };
  if (err.statusCode === 504) {
    return new GatewayTimeoutError(err.message, err.code, details);
  }
  if (err.statusCode === 503) {
    return new ServiceUnavailableError(err.message, err.code, details);
  }
  if (err.statusCode === 400 || err.statusCode === 413) {
    return new BadRequestError(err.message, err.code, details);
  }
  return new BadGatewayError(err.message, err.code, details);
}

export async function listInvoiceExtractions(
  workspaceId: string,
  invoiceId: string,
): Promise<InvoiceExtractionDto[]> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, workspaceId },
    select: { id: true },
  });

  if (!invoice) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  return prisma.invoiceExtraction.findMany({
    where: { invoiceId: invoice.id },
    orderBy: { createdAt: 'desc' },
    select: extractionSelect,
  });
}

export async function extractInvoiceDocument(
  workspaceId: string,
  invoiceId: string,
  options: {
    idempotencyKey?: string | undefined;
    force?: boolean | undefined;
    requestId?: string | undefined;
    provider?: AIExtractionProvider | undefined;
    actorId?: string | null | undefined;
  } = {},
): Promise<ExtractInvoiceResult> {
  const existing = await prisma.invoice.findFirst({
    where: { id: invoiceId, workspaceId },
    select: invoiceSelect,
  });

  if (!existing) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  if (!EDITABLE_STATUSES.has(existing.status)) {
    throw new ConflictError(
      `Cannot run extraction while invoice is in status '${existing.status}'`,
      'INVOICE_NOT_EDITABLE',
    );
  }

  if (!existing.fileUrl) {
    throw new BadRequestError(
      'Upload an invoice document before running extraction',
      'DOCUMENT_REQUIRED',
    );
  }

  const fileBuffer = await readPrivateFile(existing.fileUrl);
  const documentSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

  // 1. Explicit idempotency key replay
  if (options.idempotencyKey) {
    const cachedByKey = await prisma.invoiceExtraction.findUnique({
      where: {
        invoiceId_idempotencyKey: {
          invoiceId: existing.id,
          idempotencyKey: options.idempotencyKey,
        },
      },
      select: extractionSelect,
    });
    if (cachedByKey) {
      return {
        invoice: toInvoiceDto(existing),
        extraction: cachedByKey,
        idempotentReplay: true,
      };
    }
  }

  // 2. Document-content safe retry replay unless caller passes force: true
  if (!options.force) {
    const cachedByHash = await prisma.invoiceExtraction.findFirst({
      where: {
        invoiceId: existing.id,
        documentSha256,
        extractionStatus: { in: ['SUCCEEDED', 'NEEDS_CORRECTION'] },
      },
      orderBy: { createdAt: 'desc' },
      select: extractionSelect,
    });
    if (cachedByHash) {
      return {
        invoice: toInvoiceDto(existing),
        extraction: cachedByHash,
        idempotentReplay: true,
      };
    }
  }

  const aiProvider = options.provider ?? getAIExtractionProvider();
  const started = performance.now();

  let rawResult;
  try {
    rawResult = await aiProvider.extractInvoice({
      invoiceId: existing.id,
      fileBuffer,
      mimeType: existing.fileMimeType ?? 'application/pdf',
      originalName: existing.fileOriginalName ?? 'invoice.pdf',
      ...(options.requestId ? { requestId: options.requestId } : {}),
    });
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const upstreamErr =
      err instanceof AIExtractionUpstreamError
        ? err
        : new AIExtractionUpstreamError(
            'AI_EXTRACTION_FAILED',
            'Unexpected extraction failure',
            502,
          );

    // Record traceable FAILED attempt without storing raw invoice text or mutating invoice fields.
    // Leave idempotencyKey null so callers can safely retry with the same key.
    const failedExtraction = await prisma.invoiceExtraction.create({
      data: {
        invoiceId: existing.id,
        idempotencyKey: null,
        documentSha256,
        extractionStatus: 'FAILED',
        extractionMethod: null,
        extractedData: {},
        confidenceData: {},
        warnings: [upstreamErr.code],
        provider: aiProvider.name,
        model: null,
        latencyMs,
        errorMessage: upstreamErr.message.slice(0, 300),
      },
      select: extractionSelect,
    });

    await recordAuditEvent(prisma, {
      workspaceId,
      actorId: options.actorId ?? null,
      action: 'INVOICE_EXTRACTION_FAILED',
      entityType: 'Invoice',
      entityId: existing.id,
      metadata: {
        extractionId: failedExtraction.id,
        code: upstreamErr.code,
        provider: aiProvider.name,
      },
    });

    logger.warn(
      {
        invoiceId: existing.id,
        extractionId: failedExtraction.id,
        code: upstreamErr.code,
        latencyMs,
      },
      'Invoice AI extraction failed; original invoice preserved',
    );

    throw mapUpstreamFailureToHttpError(upstreamErr, failedExtraction.id);
  }

  // Node.js trust-boundary re-validation of all extracted fields.
  const warnings = [...rawResult.warnings];
  const ext = rawResult.extracted;

  let extractedBaseUnits: bigint | null = null;
  if (ext.total_amount !== null) {
    try {
      const parsed = parseAmountToBaseUnits(ext.total_amount);
      if (parsed > 0n) {
        extractedBaseUnits = parsed;
      } else {
        warnings.push('NON_POSITIVE_EXTRACTED_AMOUNT');
      }
    } catch {
      warnings.push('INVALID_EXTRACTED_AMOUNT');
    }
  }

  let validExtractedWallet: string | null = null;
  if (ext.destination_wallet !== null) {
    if (isValidStellarPublicKey(ext.destination_wallet)) {
      validExtractedWallet = ext.destination_wallet;
    } else {
      warnings.push('INVALID_EXTRACTED_WALLET');
    }
  }

  const parsedInvoiceDate = parseSafeIsoDate(ext.invoice_date);
  let parsedDueDate = parseSafeIsoDate(ext.due_date);
  if (parsedInvoiceDate && parsedDueDate && parsedDueDate.getTime() < parsedInvoiceDate.getTime()) {
    warnings.push('INVALID_EXTRACTED_DATE_RANGE');
    parsedDueDate = null;
  }

  if (rawResult.confidence.overall < CONFIDENCE_CORRECTION_THRESHOLD) {
    warnings.push('LOW_EXTRACTION_CONFIDENCE');
  }

  const nextVendorName = ext.vendor_name ?? existing.vendorName;
  const nextInvoiceNumber = ext.invoice_number ?? existing.invoiceNumber;
  const nextAmountBaseUnits =
    extractedBaseUnits ??
    (existing.amount !== null ? parseAmountToBaseUnits(existing.amount.toString()) : null);
  const nextCurrency = ext.currency ?? existing.currency;
  const nextDestinationWallet = validExtractedWallet ?? existing.destinationWallet;
  const nextInvoiceDate = parsedInvoiceDate ?? existing.invoiceDate;
  const nextDueDate = parsedDueDate ?? existing.dueDate;
  const nextDescription = ext.description ?? existing.description;

  const dedupedWarnings = Array.from(new Set(warnings));
  const hasBlockingWarning =
    dedupedWarnings.includes('PROMPT_INJECTION_DETECTED') ||
    dedupedWarnings.includes('LOW_EXTRACTION_CONFIDENCE') ||
    dedupedWarnings.includes('INVALID_EXTRACTED_WALLET') ||
    dedupedWarnings.includes('INVALID_EXTRACTED_DATE_RANGE') ||
    dedupedWarnings.includes('NON_POSITIVE_EXTRACTED_AMOUNT') ||
    dedupedWarnings.includes('INVALID_EXTRACTED_AMOUNT');

  const needsCorrection =
    hasBlockingWarning || !nextVendorName || !nextInvoiceNumber || nextAmountBaseUnits === null;

  // Optionally suggest/link an EXISTING same-workspace vendor by exact wallet match.
  // AI extraction NEVER creates vendors and NEVER modifies vendor.isApproved.
  let nextVendorId = existing.vendorId;
  if (!nextVendorId && validExtractedWallet) {
    const matchedVendor = await prisma.vendor.findFirst({
      where: {
        workspaceId,
        walletAddress: validExtractedWallet,
      },
      select: { id: true },
    });
    if (matchedVendor) {
      nextVendorId = matchedVendor.id;
    }
  }

  const nextFingerprint = computeInvoiceFingerprint({
    workspaceId,
    vendorId: nextVendorId,
    vendorName: nextVendorName,
    invoiceNumber: nextInvoiceNumber,
    amountBaseUnits: nextAmountBaseUnits,
    currency: nextCurrency,
    assetCode: existing.assetCode,
  });

  try {
    return await prisma.$transaction(async (tx) => {
      let duplicateInvoiceId: string | null = null;
      if (nextFingerprint) {
        const dup = await tx.invoice.findFirst({
          where: {
            workspaceId,
            invoiceFingerprint: nextFingerprint,
            id: { not: existing.id },
          },
          select: { id: true },
        });
        if (dup) {
          duplicateInvoiceId = dup.id;
        }
      }

      const finalWarnings = duplicateInvoiceId
        ? Array.from(new Set([...dedupedWarnings, 'DUPLICATE_INVOICE_DETECTED']))
        : dedupedWarnings;

      const extractionStatus =
        duplicateInvoiceId || needsCorrection ? 'NEEDS_CORRECTION' : 'SUCCEEDED';

      const extraction = await tx.invoiceExtraction.create({
        data: {
          invoiceId: existing.id,
          idempotencyKey: options.idempotencyKey ?? null,
          documentSha256,
          extractionStatus,
          extractionMethod: rawResult.meta.extraction_method,
          extractedData: rawResult.extracted,
          confidenceData: rawResult.confidence,
          warnings: finalWarnings,
          provider: rawResult.meta.provider,
          model: rawResult.meta.model,
          latencyMs: rawResult.meta.latency_ms,
        },
        select: extractionSelect,
      });

      const nextAmountDecimal =
        nextAmountBaseUnits !== null
          ? new Prisma.Decimal(formatBaseUnitsToDecimal(nextAmountBaseUnits))
          : null;

      const nextStatus: InvoiceStatus = duplicateInvoiceId
        ? InvoiceStatus.BLOCKED
        : needsCorrection
          ? InvoiceStatus.NEEDS_CORRECTION
          : InvoiceStatus.EXTRACTED;

      const updateResult = await tx.invoice.updateMany({
        where: { id: existing.id, workspaceId, version: existing.version },
        data: {
          vendorId: nextVendorId,
          vendorName: nextVendorName,
          invoiceNumber: nextInvoiceNumber,
          invoiceDate: nextInvoiceDate,
          dueDate: nextDueDate,
          description: nextDescription,
          amount: nextAmountDecimal,
          currency: nextCurrency,
          destinationWallet: nextDestinationWallet,
          lineItems: ext.line_items,
          // Avoid violating unique constraint if duplicate was detected; keep invoice blocked instead.
          ...(duplicateInvoiceId ? {} : { invoiceFingerprint: nextFingerprint }),
          status: nextStatus,
          ...(duplicateInvoiceId
            ? {
                policyStatus: PolicyDecision.BLOCKED,
                policyReason: `Duplicate invoice detected matching ${duplicateInvoiceId}`,
              }
            : {}),
          version: { increment: 1 },
        },
      });
      if (updateResult.count === 0) {
        throw new ConflictError(
          'Invoice was modified concurrently while extraction was running',
          'CONFLICT',
        );
      }
      const updatedInvoice = await tx.invoice.findUniqueOrThrow({
        where: { id: existing.id },
        select: invoiceSelect,
      });

      await recordAuditEvent(tx, {
        workspaceId,
        actorId: options.actorId ?? null,
        action: 'INVOICE_EXTRACTION_COMPLETED',
        entityType: 'Invoice',
        entityId: existing.id,
        metadata: {
          extractionId: extraction.id,
          extractionStatus,
          nextStatus,
          provider: rawResult.meta.provider,
          warningsCount: finalWarnings.length,
        },
      });

      return {
        invoice: toInvoiceDto(updatedInvoice),
        extraction,
        idempotentReplay: false,
      };
    });
  } catch (error) {
    // Handle concurrent identical idempotencyKey race safely.
    if (
      options.idempotencyKey &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const concurrent = await prisma.invoiceExtraction.findUnique({
        where: {
          invoiceId_idempotencyKey: {
            invoiceId: existing.id,
            idempotencyKey: options.idempotencyKey,
          },
        },
        select: extractionSelect,
      });
      const currentInvoice = await prisma.invoice.findFirst({
        where: { id: existing.id, workspaceId },
        select: invoiceSelect,
      });
      if (concurrent && currentInvoice) {
        return {
          invoice: toInvoiceDto(currentInvoice),
          extraction: concurrent,
          idempotentReplay: true,
        };
      }
    }
    throw error;
  }
}
