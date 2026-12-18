import { ReceiptVerificationStatus } from '@prisma/client';
import PDFDocument from 'pdfkit';
import type { PaymentReceiptDto } from './receipts.service.js';

function cleanPdfText(value: string | null | undefined, fallback = 'N/A', maxLength = 240): string {
  if (!value) return fallback;
  const sanitized = value.replace(/[\p{Cc}]/gu, ' ').trim();
  if (!sanitized) return fallback;
  return sanitized.length > maxLength ? `${sanitized.slice(0, maxLength - 3)}...` : sanitized;
}

function drawKeyValueRow(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  yOffset?: number,
): void {
  if (yOffset !== undefined) {
    doc.y = yOffset;
  }
  const startY = doc.y;
  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#475569')
    .text(label, 50, startY, { width: 155 });

  doc.font('Helvetica').fontSize(9.5).fillColor('#0F172A').text(value, 210, startY, { width: 335 });

  doc.moveDown(0.35);
}

function drawSectionHeading(doc: PDFKit.PDFDocument, title: string): void {
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text(title, 50);
  const lineY = doc.y + 2;
  doc.moveTo(50, lineY).lineTo(545, lineY).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
  doc.y = lineY + 8;
}

export async function generateReceiptPdfBuffer(receipt: PaymentReceiptDto): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: {
        Title: `OrbitOps Receipt ${cleanPdfText(receipt.receiptNumber, 'RECEIPT', 40)}`,
        Author: 'OrbitOps Financial Settlement Backend',
        Subject: `Payment Receipt for ${cleanPdfText(receipt.paymentId, '', 64)}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', (err: Error) => {
      reject(err);
    });

    // Header
    doc
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor('#0F172A')
      .text('ORBITOPS PAYMENT RECEIPT', 50, 48);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#475569')
      .text(`Receipt Number: ${cleanPdfText(receipt.receiptNumber)}`, 50, 72)
      .text(`Receipt ID: ${cleanPdfText(receipt.receiptId)}`)
      .text(`Generated (UTC): ${receipt.generatedAt.toISOString()}`);

    // Prominent Verification Status Banner
    doc.moveDown(0.6);
    const bannerY = doc.y;
    const isConfirmed =
      receipt.isConfirmed && receipt.verificationStatus === ReceiptVerificationStatus.CONFIRMED;
    const bannerColor = isConfirmed
      ? '#ECFDF5'
      : receipt.verificationStatus === ReceiptVerificationStatus.FAILED ||
          receipt.verificationStatus === ReceiptVerificationStatus.EXPIRED
        ? '#FEF2F2'
        : '#FFFBEB';
    const borderColor = isConfirmed
      ? '#10B981'
      : receipt.verificationStatus === ReceiptVerificationStatus.FAILED ||
          receipt.verificationStatus === ReceiptVerificationStatus.EXPIRED
        ? '#EF4444'
        : '#F59E0B';
    const textColor = isConfirmed
      ? '#065F46'
      : receipt.verificationStatus === ReceiptVerificationStatus.FAILED ||
          receipt.verificationStatus === ReceiptVerificationStatus.EXPIRED
        ? '#991B1B'
        : '#92400E';

    doc
      .roundedRect(50, bannerY, 495, isConfirmed ? 40 : 54, 4)
      .fillAndStroke(bannerColor, borderColor);
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(textColor)
      .text(
        `STATUS: ${receipt.verificationStatus} — ${cleanPdfText(receipt.verificationLabel)}`,
        62,
        bannerY + 10,
        { width: 470 },
      );

    if (!isConfirmed) {
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(textColor)
        .text(
          'NOTICE: This payment is NOT confirmed as settled on the Stellar ledger. Do not treat this receipt as proof of final settlement.',
          62,
          bannerY + 27,
          { width: 470 },
        );
    }

    doc.y = bannerY + (isConfirmed ? 52 : 66);

    // Workspace & Invoice Section
    drawSectionHeading(doc, '1. Workspace & Invoice Reference');
    drawKeyValueRow(doc, 'Workspace Name', cleanPdfText(receipt.workspace.name));
    drawKeyValueRow(doc, 'Workspace ID', cleanPdfText(receipt.workspace.id));
    drawKeyValueRow(doc, 'Invoice ID', cleanPdfText(receipt.invoice.id));
    drawKeyValueRow(doc, 'Invoice Number', cleanPdfText(receipt.invoice.invoiceNumber));
    drawKeyValueRow(doc, 'Invoice Status', cleanPdfText(receipt.invoice.status));
    drawKeyValueRow(doc, 'Invoice Date', cleanPdfText(receipt.invoice.invoiceDate));
    drawKeyValueRow(doc, 'Due Date', cleanPdfText(receipt.invoice.dueDate));
    drawKeyValueRow(
      doc,
      'Description',
      cleanPdfText(receipt.invoice.description, 'No description'),
    );

    // Vendor Section
    drawSectionHeading(doc, '2. Vendor Details');
    drawKeyValueRow(doc, 'Vendor Name', cleanPdfText(receipt.vendor.name));
    drawKeyValueRow(doc, 'Vendor ID', cleanPdfText(receipt.vendor.id));
    drawKeyValueRow(doc, 'Vendor Email', cleanPdfText(receipt.vendor.email));
    drawKeyValueRow(doc, 'Vendor Approval', receipt.vendor.isApproved ? 'Approved' : 'Unapproved');
    drawKeyValueRow(doc, 'Approved Wallet', cleanPdfText(receipt.vendor.walletAddress));

    // Payment & Stellar Settlement Section
    drawSectionHeading(doc, '3. Payment & Stellar Verification Evidence');
    drawKeyValueRow(doc, 'Payment ID', cleanPdfText(receipt.paymentId));
    drawKeyValueRow(
      doc,
      'Amount',
      `${cleanPdfText(receipt.amount)} ${cleanPdfText(receipt.asset)}`,
    );
    drawKeyValueRow(doc, 'Asset Issuer', cleanPdfText(receipt.assetIssuer));
    drawKeyValueRow(doc, 'Stellar Network', cleanPdfText(receipt.network));
    drawKeyValueRow(doc, 'Network Passphrase', cleanPdfText(receipt.networkPassphrase));
    drawKeyValueRow(doc, 'Source Wallet', cleanPdfText(receipt.sourceWallet));
    drawKeyValueRow(doc, 'Destination Wallet', cleanPdfText(receipt.destination));
    drawKeyValueRow(
      doc,
      'Stellar Transaction Hash',
      cleanPdfText(receipt.transactionHash, 'Not available — transaction not submitted on-chain'),
    );
    drawKeyValueRow(
      doc,
      'Ledger Sequence',
      receipt.ledger !== null ? String(receipt.ledger) : 'Not recorded on ledger',
    );
    drawKeyValueRow(
      doc,
      'Fee Charged (base units)',
      cleanPdfText(receipt.feeCharged, 'Not confirmed'),
    );
    drawKeyValueRow(
      doc,
      'Confirmation Timestamp (UTC)',
      receipt.confirmedAt ? receipt.confirmedAt.toISOString() : 'Not confirmed',
    );
    if (receipt.failureReason) {
      drawKeyValueRow(doc, 'Failure / Notice Reason', cleanPdfText(receipt.failureReason));
    }

    // Footer
    doc.moveDown(0.8);
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748B')
      .text(
        'Generated from verified OrbitOps PostgreSQL records and Stellar Testnet Horizon responses. OrbitOps is non-custodial and never stores private keys or seed phrases.',
        50,
        doc.y,
        { width: 495 },
      );

    doc.end();
  });
}
