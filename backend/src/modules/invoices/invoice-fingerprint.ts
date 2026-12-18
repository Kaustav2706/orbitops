import crypto from 'node:crypto';

export interface FingerprintInput {
  workspaceId: string;
  vendorId?: string | null;
  vendorName?: string | null;
  invoiceNumber?: string | null;
  amountBaseUnits?: bigint | null;
  currency?: string | null;
  assetCode?: string | null;
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function normalizeInvoiceNumber(value: string): string {
  return value.trim().replace(/\s+/g, '').toUpperCase();
}

/**
 * Generates a deterministic SHA-256 invoice fingerprint scoped to the workspace.
 * Returns null if insufficient identifying fields exist yet (e.g. blank upload draft).
 */
export function computeInvoiceFingerprint(input: FingerprintInput): string | null {
  const invoiceNum = input.invoiceNumber ? normalizeInvoiceNumber(input.invoiceNumber) : '';
  const vendorKey = input.vendorId
    ? `id:${input.vendorId.toLowerCase()}`
    : input.vendorName
      ? `name:${normalizeWhitespace(input.vendorName).toLowerCase()}`
      : '';

  if (
    !invoiceNum ||
    !vendorKey ||
    input.amountBaseUnits === null ||
    input.amountBaseUnits === undefined
  ) {
    return null;
  }

  const currency = (input.currency ?? 'USD').trim().toUpperCase();
  const assetCode = (input.assetCode ?? 'USDC').trim().toUpperCase();

  const canonical = [
    `ws:${input.workspaceId.toLowerCase()}`,
    `vendor:${vendorKey}`,
    `inv:${invoiceNum}`,
    `units:${input.amountBaseUnits.toString()}`,
    `cur:${currency}`,
    `asset:${assetCode}`,
  ].join('|');

  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
