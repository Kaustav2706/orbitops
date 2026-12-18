import type { Request, Response } from 'express';
import { ForbiddenError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { generateReceiptPdfBuffer } from './receipts.pdf.js';
import { getOrGeneratePaymentReceipt } from './receipts.service.js';

function sanitizeDownloadFilename(receiptNumber: string): string {
  const safe = receiptNumber.replace(/[^A-Za-z0-9_-]/g, '');
  return `orbitops-receipt-${safe || 'payment'}.pdf`;
}

export async function getPaymentReceiptHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const paymentId = req.params['paymentId'] ?? '';
  const receipt = await getOrGeneratePaymentReceipt(
    req.workspace.id,
    paymentId,
    req.user?.id ?? null,
  );
  sendSuccess(res, receipt, 200);
}

export async function downloadPaymentReceiptPdfHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const paymentId = req.params['paymentId'] ?? '';
  const receipt = await getOrGeneratePaymentReceipt(
    req.workspace.id,
    paymentId,
    req.user?.id ?? null,
  );
  const pdfBuffer = await generateReceiptPdfBuffer(receipt);
  const filename = sanitizeDownloadFilename(receipt.receiptNumber);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(pdfBuffer);
}
