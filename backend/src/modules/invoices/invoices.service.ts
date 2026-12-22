import { InvoiceStatus, Prisma, WorkspaceRole, type PolicyDecision } from '@prisma/client';
import { prisma } from '../../config/database.js';
import {
  deletePrivateFileIfExists,
  readPrivateFile,
  savePrivateFile,
  validateUploadedFile,
} from '../../services/storage/local-storage.service.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { computeInvoiceFingerprint } from './invoice-fingerprint.js';
import type {
  CreateInvoiceInput,
  ListInvoicesQuery,
  UpdateInvoiceInput,
} from './invoices.schemas.js';

export const EDITABLE_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  InvoiceStatus.DRAFT,
  InvoiceStatus.EXTRACTED,
  InvoiceStatus.NEEDS_CORRECTION,
  InvoiceStatus.BLOCKED,
  InvoiceStatus.READY_FOR_APPROVAL,
]);

const DELETABLE_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  InvoiceStatus.DRAFT,
  InvoiceStatus.NEEDS_CORRECTION,
  InvoiceStatus.REJECTED,
]);

export interface InvoiceDto {
  id: string;
  workspaceId: string;
  vendorId: string | null;
  createdBy: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  invoiceDate: Date | null;
  dueDate: Date | null;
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
  lineItems: unknown;
  status: InvoiceStatus;
  policyStatus: PolicyDecision | null;
  policyReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  vendor: {
    id: string;
    name: string;
    walletAddress: string;
    isApproved: boolean;
  } | null;
}

export const invoiceSelect = {
  id: true,
  workspaceId: true,
  vendorId: true,
  createdBy: true,
  invoiceNumber: true,
  vendorName: true,
  invoiceDate: true,
  dueDate: true,
  description: true,
  amount: true,
  currency: true,
  assetCode: true,
  destinationWallet: true,
  invoiceFingerprint: true,
  fileUrl: true,
  fileMimeType: true,
  fileOriginalName: true,
  fileSizeBytes: true,
  lineItems: true,
  status: true,
  policyStatus: true,
  policyReason: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  vendor: {
    select: {
      id: true,
      name: true,
      walletAddress: true,
      isApproved: true,
    },
  },
} satisfies Prisma.InvoiceSelect;

export type SelectedInvoice = Prisma.InvoiceGetPayload<{ select: typeof invoiceSelect }>;

export function toInvoiceDto(record: SelectedInvoice): InvoiceDto {
  const formattedAmount = record.amount
    ? formatBaseUnitsToDecimal(parseAmountToBaseUnits(record.amount.toString()), true)
    : null;

  return {
    id: record.id,
    workspaceId: record.workspaceId,
    vendorId: record.vendorId,
    createdBy: record.createdBy,
    invoiceNumber: record.invoiceNumber,
    vendorName: record.vendorName,
    invoiceDate: record.invoiceDate,
    dueDate: record.dueDate,
    description: record.description,
    amount: formattedAmount,
    currency: record.currency,
    assetCode: record.assetCode,
    destinationWallet: record.destinationWallet,
    invoiceFingerprint: record.invoiceFingerprint,
    hasDocument: record.fileUrl !== null,
    fileMimeType: record.fileMimeType,
    fileOriginalName: record.fileOriginalName,
    fileSizeBytes: record.fileSizeBytes,
    lineItems: record.lineItems,
    status: record.status,
    policyStatus: record.policyStatus,
    policyReason: record.policyReason,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    vendor: record.vendor,
  };
}

async function resolveWorkspaceVendor(
  workspaceId: string,
  vendorId: string,
): Promise<{ id: string; name: string; walletAddress: string }> {
  const vendor = await prisma.vendor.findFirst({
    where: {
      id: vendorId,
      workspaceId,
    },
    select: {
      id: true,
      name: true,
      walletAddress: true,
    },
  });

  if (!vendor) {
    throw new NotFoundError('Vendor not found in this workspace', 'VENDOR_NOT_FOUND');
  }

  return vendor;
}

async function assertNoDuplicateFingerprint(
  workspaceId: string,
  fingerprint: string | null,
  excludeInvoiceId?: string,
): Promise<void> {
  if (!fingerprint) return;

  const existing = await prisma.invoice.findFirst({
    where: {
      workspaceId,
      invoiceFingerprint: fingerprint,
      ...(excludeInvoiceId ? { id: { not: excludeInvoiceId } } : {}),
    },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError('Duplicate invoice detected in this workspace', 'DUPLICATE_INVOICE', {
      duplicateInvoiceId: existing.id,
    });
  }
}

export async function listInvoices(
  workspaceId: string,
  query: ListInvoicesQuery,
): Promise<InvoiceDto[]> {
  const where: Prisma.InvoiceWhereInput = {
    workspaceId,
  };

  if (query.status !== undefined) {
    where.status = query.status;
  }
  if (query.vendorId !== undefined) {
    where.vendorId = query.vendorId;
  }

  const records = await prisma.invoice.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: invoiceSelect,
  });

  return records.map(toInvoiceDto);
}

export async function getInvoiceById(workspaceId: string, invoiceId: string): Promise<InvoiceDto> {
  const record = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      workspaceId,
    },
    select: invoiceSelect,
  });

  if (!record) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  return toInvoiceDto(record);
}

export async function createInvoice(
  workspaceId: string,
  userId: string,
  input: CreateInvoiceInput,
): Promise<InvoiceDto> {
  const vendor = input.vendorId ? await resolveWorkspaceVendor(workspaceId, input.vendorId) : null;

  const amountBaseUnits = input.amount !== undefined ? parseAmountToBaseUnits(input.amount) : null;
  const amountDecimal =
    amountBaseUnits !== null ? new Prisma.Decimal(formatBaseUnitsToDecimal(amountBaseUnits)) : null;

  const resolvedVendorName = input.vendorName ?? vendor?.name ?? null;
  const resolvedDestinationWallet = input.destinationWallet ?? vendor?.walletAddress ?? null;

  const fingerprint = computeInvoiceFingerprint({
    workspaceId,
    vendorId: vendor?.id ?? null,
    vendorName: resolvedVendorName,
    invoiceNumber: input.invoiceNumber ?? null,
    amountBaseUnits,
    currency: input.currency,
    assetCode: input.assetCode,
  });

  await assertNoDuplicateFingerprint(workspaceId, fingerprint);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.invoice.create({
        data: {
          workspaceId,
          vendorId: vendor?.id ?? null,
          createdBy: userId,
          invoiceNumber: input.invoiceNumber ?? null,
          vendorName: resolvedVendorName,
          invoiceDate: input.invoiceDate ? new Date(input.invoiceDate) : null,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          description: input.description ?? null,
          amount: amountDecimal,
          currency: input.currency,
          assetCode: input.assetCode,
          destinationWallet: resolvedDestinationWallet,
          invoiceFingerprint: fingerprint,
          status: InvoiceStatus.DRAFT,
        },
        select: invoiceSelect,
      });

      await recordAuditEvent(tx, {
        workspaceId,
        actorId: userId,
        action: 'INVOICE_CREATED',
        entityType: 'Invoice',
        entityId: row.id,
        metadata: {
          vendorId: row.vendorId,
          invoiceNumber: row.invoiceNumber,
          amount:
            row.amount !== null
              ? formatBaseUnitsToDecimal(parseAmountToBaseUnits(row.amount.toString()), true)
              : null,
          assetCode: row.assetCode,
        },
      });

      return row;
    });

    return toInvoiceDto(created);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Duplicate invoice detected in this workspace', 'DUPLICATE_INVOICE');
    }
    throw error;
  }
}

export async function updateInvoice(
  workspaceId: string,
  invoiceId: string,
  input: UpdateInvoiceInput,
): Promise<InvoiceDto> {
  const existing = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      workspaceId,
    },
    select: invoiceSelect,
  });

  if (!existing) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  if (!EDITABLE_STATUSES.has(existing.status)) {
    throw new ConflictError(
      `Invoice cannot be edited while in status '${existing.status}'`,
      'INVOICE_NOT_EDITABLE',
    );
  }

  const nextVendorId = input.vendorId === undefined ? existing.vendorId : input.vendorId;
  const vendor = nextVendorId ? await resolveWorkspaceVendor(workspaceId, nextVendorId) : null;

  const nextVendorName =
    input.vendorName !== undefined
      ? input.vendorName
      : input.vendorId !== undefined
        ? (vendor?.name ?? null)
        : existing.vendorName;

  const nextInvoiceNumber =
    input.invoiceNumber !== undefined ? input.invoiceNumber : existing.invoiceNumber;

  const nextInvoiceDate =
    input.invoiceDate !== undefined
      ? input.invoiceDate
        ? new Date(input.invoiceDate)
        : null
      : existing.invoiceDate;

  const nextDueDate =
    input.dueDate !== undefined
      ? input.dueDate
        ? new Date(input.dueDate)
        : null
      : existing.dueDate;

  if (nextInvoiceDate && nextDueDate && nextDueDate.getTime() < nextInvoiceDate.getTime()) {
    throw new BadRequestError('dueDate cannot be earlier than invoiceDate', 'INVALID_DATE_RANGE');
  }

  const nextAmountBaseUnits =
    input.amount !== undefined
      ? input.amount !== null
        ? parseAmountToBaseUnits(input.amount)
        : null
      : existing.amount !== null
        ? parseAmountToBaseUnits(existing.amount.toString())
        : null;

  const nextAmountDecimal =
    nextAmountBaseUnits !== null
      ? new Prisma.Decimal(formatBaseUnitsToDecimal(nextAmountBaseUnits))
      : null;

  const nextCurrency = input.currency ?? existing.currency;
  const nextAssetCode = input.assetCode ?? existing.assetCode;
  const nextDestinationWallet =
    input.destinationWallet !== undefined
      ? input.destinationWallet
      : input.vendorId !== undefined && existing.destinationWallet === null
        ? (vendor?.walletAddress ?? null)
        : existing.destinationWallet;

  const nextDescription =
    input.description !== undefined ? input.description : existing.description;

  const nextFingerprint = computeInvoiceFingerprint({
    workspaceId,
    vendorId: nextVendorId,
    vendorName: nextVendorName,
    invoiceNumber: nextInvoiceNumber,
    amountBaseUnits: nextAmountBaseUnits,
    currency: nextCurrency,
    assetCode: nextAssetCode,
  });

  await assertNoDuplicateFingerprint(workspaceId, nextFingerprint, existing.id);

  const nextStatus =
    existing.status === InvoiceStatus.BLOCKED ||
    existing.status === InvoiceStatus.READY_FOR_APPROVAL ||
    existing.status === InvoiceStatus.NEEDS_CORRECTION ||
    existing.status === InvoiceStatus.EXTRACTED
      ? InvoiceStatus.DRAFT
      : existing.status;

  try {
    const updated = await prisma.invoice.update({
      where: { id: existing.id },
      data: {
        vendorId: nextVendorId,
        vendorName: nextVendorName,
        invoiceNumber: nextInvoiceNumber,
        invoiceDate: nextInvoiceDate,
        dueDate: nextDueDate,
        description: nextDescription,
        amount: nextAmountDecimal,
        currency: nextCurrency,
        assetCode: nextAssetCode,
        destinationWallet: nextDestinationWallet,
        invoiceFingerprint: nextFingerprint,
        status: nextStatus,
        policyStatus: null,
        policyReason: null,
        version: { increment: 1 },
      },
      select: invoiceSelect,
    });

    return toInvoiceDto(updated);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('Duplicate invoice detected in this workspace', 'DUPLICATE_INVOICE');
    }
    throw error;
  }
}

export async function deleteInvoice(
  workspaceId: string,
  invoiceId: string,
  actorId: string,
  actorRole: WorkspaceRole,
): Promise<void> {
  const existing = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      workspaceId,
    },
    select: {
      id: true,
      createdBy: true,
      status: true,
      fileUrl: true,
    },
  });

  if (!existing) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  if (actorRole !== WorkspaceRole.ADMIN && existing.createdBy !== actorId) {
    throw new ForbiddenError(
      'Only workspace ADMIN or the invoice creator can delete this invoice',
      'INSUFFICIENT_ROLE',
    );
  }

  if (!DELETABLE_STATUSES.has(existing.status)) {
    throw new ConflictError(
      `Invoice cannot be deleted while in status '${existing.status}'`,
      'INVOICE_NOT_DELETABLE',
    );
  }

  await prisma.invoice.delete({
    where: { id: existing.id },
  });

  if (existing.fileUrl) {
    await deletePrivateFileIfExists(existing.fileUrl);
  }
}

export async function uploadInvoiceDocument(
  workspaceId: string,
  invoiceId: string,
  file: Express.Multer.File | undefined,
  actorId: string | null = null,
): Promise<InvoiceDto> {
  if (!file) {
    throw new BadRequestError('Document file is required in form field "file"', 'FILE_REQUIRED');
  }

  const existing = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      workspaceId,
    },
    select: {
      id: true,
      status: true,
      fileUrl: true,
    },
  });

  if (!existing) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  if (!EDITABLE_STATUSES.has(existing.status)) {
    throw new ConflictError(
      `Cannot upload document while invoice is in status '${existing.status}'`,
      'INVOICE_NOT_EDITABLE',
    );
  }

  const validated = validateUploadedFile(file);
  const stored = await savePrivateFile(workspaceId, validated);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          fileUrl: stored.storageKey,
          fileMimeType: stored.mimeType,
          fileOriginalName: stored.sanitizedOriginalName,
          fileSizeBytes: stored.sizeBytes,
          status: InvoiceStatus.DRAFT,
          policyStatus: null,
          policyReason: null,
          version: { increment: 1 },
        },
        select: invoiceSelect,
      });

      await recordAuditEvent(tx, {
        workspaceId,
        actorId,
        action: 'INVOICE_DOCUMENT_UPLOADED',
        entityType: 'Invoice',
        entityId: row.id,
        metadata: {
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
        },
      });

      return row;
    });

    if (existing.fileUrl && existing.fileUrl !== stored.storageKey) {
      await deletePrivateFileIfExists(existing.fileUrl);
    }

    return toInvoiceDto(updated);
  } catch (error) {
    await deletePrivateFileIfExists(stored.storageKey);
    throw error;
  }
}

export async function getInvoiceDocument(
  workspaceId: string,
  invoiceId: string,
): Promise<{
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}> {
  const invoice = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      workspaceId,
    },
    select: {
      fileUrl: true,
      fileMimeType: true,
      fileOriginalName: true,
    },
  });

  if (!invoice) {
    throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
  }

  if (!invoice.fileUrl) {
    throw new NotFoundError('No document uploaded for this invoice', 'DOCUMENT_NOT_FOUND');
  }

  const buffer = await readPrivateFile(invoice.fileUrl);
  return {
    buffer,
    mimeType: invoice.fileMimeType ?? 'application/octet-stream',
    originalName: invoice.fileOriginalName ?? 'invoice-document',
  };
}
