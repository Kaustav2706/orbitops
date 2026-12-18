import { PaymentStatus, ReceiptVerificationStatus } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { stellarConfig } from '../../src/config/stellar.config.js';
import {
  listAuditEventsQuerySchema,
  parseFilterBoundaryDate,
} from '../../src/modules/audit/audit.schemas.js';
import { recordAuditEvent, type AuditDbClient } from '../../src/modules/audit/audit.service.js';
import { generateReceiptPdfBuffer } from '../../src/modules/receipts/receipts.pdf.js';
import {
  buildReceiptNumber,
  buildVerificationLabel,
  resolveReceiptVerificationStatus,
  type PaymentReceiptDto,
} from '../../src/modules/receipts/receipts.service.js';

describe('M7 Audit & Payment Receipts unit tests', () => {
  it('validates audit query pagination, date boundaries, and rejects inverted ranges or extra keys', () => {
    const valid = listAuditEventsQuerySchema.parse({
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      from: '2026-12-01',
      to: '2026-12-18',
      page: '2',
      limit: '50',
      order: 'asc',
    });
    expect(valid.page).toBe(2);
    expect(valid.limit).toBe(50);
    expect(valid.order).toBe('asc');
    expect(parseFilterBoundaryDate('2026-12-01', 'start').toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    );
    expect(parseFilterBoundaryDate('2026-12-18', 'end').toISOString()).toBe(
      '2026-12-18T23:59:59.999Z',
    );

    expect(() => listAuditEventsQuerySchema.parse({ page: 0 })).toThrow();
    expect(() => listAuditEventsQuerySchema.parse({ limit: 101 })).toThrow();
    expect(() => listAuditEventsQuerySchema.parse({ unknownKey: 'x' })).toThrow();
    expect(() => listAuditEventsQuerySchema.parse({ from: 'not-a-date' })).toThrow();
    expect(() =>
      listAuditEventsQuerySchema.parse({
        from: '2026-12-20T00:00:00Z',
        to: '2026-12-18T00:00:00Z',
      }),
    ).toThrow(/from.*later than.*to/i);
  });

  it('never marks an unconfirmed or incomplete payment as CONFIRMED on receipt resolution', () => {
    expect(
      resolveReceiptVerificationStatus({
        status: PaymentStatus.PREPARED,
        transactionHash: null,
        confirmedAt: null,
      }),
    ).toBe(ReceiptVerificationStatus.PENDING);

    expect(
      resolveReceiptVerificationStatus({
        status: PaymentStatus.SUBMITTED,
        transactionHash: 'a'.repeat(64),
        confirmedAt: null,
      }),
    ).toBe(ReceiptVerificationStatus.SUBMITTED);

    expect(
      resolveReceiptVerificationStatus({
        status: PaymentStatus.FAILED,
        transactionHash: null,
        confirmedAt: null,
      }),
    ).toBe(ReceiptVerificationStatus.FAILED);

    expect(
      resolveReceiptVerificationStatus({
        status: PaymentStatus.EXPIRED,
        transactionHash: null,
        confirmedAt: null,
      }),
    ).toBe(ReceiptVerificationStatus.EXPIRED);

    // Defense-in-depth: CONFIRMED missing transactionHash or confirmedAt cannot claim confirmed.
    expect(
      resolveReceiptVerificationStatus({
        status: PaymentStatus.CONFIRMED,
        transactionHash: null,
        confirmedAt: new Date(),
      }),
    ).toBe(ReceiptVerificationStatus.PENDING);

    expect(
      resolveReceiptVerificationStatus({
        status: PaymentStatus.CONFIRMED,
        transactionHash: 'b'.repeat(64),
        confirmedAt: null,
      }),
    ).toBe(ReceiptVerificationStatus.PENDING);

    const confirmed = resolveReceiptVerificationStatus({
      status: PaymentStatus.CONFIRMED,
      transactionHash: 'c'.repeat(64),
      confirmedAt: new Date('2026-12-18T10:00:00Z'),
    });
    expect(confirmed).toBe(ReceiptVerificationStatus.CONFIRMED);
    expect(buildVerificationLabel(confirmed)).toMatch(/confirmed and verified/i);
    expect(buildVerificationLabel(ReceiptVerificationStatus.PENDING)).toMatch(/unconfirmed/i);
  });

  it('redacts sensitive keys before writing audit metadata', async () => {
    const createMock = vi.fn().mockResolvedValue({ id: 'evt-1' });
    const fakeDb = {
      auditEvent: { create: createMock },
    } as unknown as AuditDbClient;

    await recordAuditEvent(fakeDb, {
      workspaceId: 'ws-1',
      actorId: 'usr-1',
      action: 'TEST_REDACTION',
      entityType: 'Payment',
      entityId: 'pay-1',
      metadata: {
        password: 'secret-password',
        privateKey: 'S-PRIVATE-KEY',
        signedXdr: 'AAAA...',
        nested: {
          accessToken: 'jwt-value',
          safeField: 'visible',
        },
      },
    });

    expect(createMock).toHaveBeenCalledOnce();
    const callArg = createMock.mock.calls[0]?.[0] as {
      data: { metadata: Record<string, unknown> };
    };
    expect(callArg.data.metadata['password']).toBe('[REDACTED]');
    expect(callArg.data.metadata['privateKey']).toBe('[REDACTED]');
    expect(callArg.data.metadata['signedXdr']).toBe('[REDACTED]');
    expect((callArg.data.metadata['nested'] as Record<string, unknown>)['accessToken']).toBe(
      '[REDACTED]',
    );
    expect((callArg.data.metadata['nested'] as Record<string, unknown>)['safeField']).toBe(
      'visible',
    );
  });

  it('generates valid PDF buffers for both confirmed and pending receipts', async () => {
    const baseReceipt: PaymentReceiptDto = {
      receiptId: '22222222-2222-4222-8222-222222222222',
      receiptNumber: buildReceiptNumber('11111111-1111-4111-8111-111111111111'),
      paymentId: '11111111-1111-4111-8111-111111111111',
      workspace: {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Acme Ops Workspace',
      },
      invoice: {
        id: '44444444-4444-4444-8444-444444444444',
        invoiceNumber: 'INV-2026-009',
        invoiceDate: '2026-12-01T00:00:00.000Z',
        dueDate: '2026-12-15T00:00:00.000Z',
        description: 'Cloud compute\nservices\tquarterly',
        currency: 'USDC',
        assetCode: 'USDC',
        status: 'CONFIRMED',
      },
      vendor: {
        id: '55555555-5555-4555-8555-555555555555',
        name: 'Vendor LLC',
        email: 'billing@vendor.example',
        walletAddress: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        isApproved: true,
      },
      amount: '42.5000000',
      asset: 'USDC',
      assetIssuer: stellarConfig.usdcIssuer,
      sourceWallet: 'GBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHT',
      destination: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      network: 'testnet',
      networkPassphrase: stellarConfig.networkPassphrase,
      transactionHash: 'd'.repeat(64),
      ledger: 987654,
      feeCharged: '100',
      confirmedAt: new Date('2026-12-18T11:00:00.000Z'),
      verifiedAt: '2026-12-18T11:00:05.000Z',
      verificationStatus: ReceiptVerificationStatus.CONFIRMED,
      verificationLabel: buildVerificationLabel(ReceiptVerificationStatus.CONFIRMED),
      isConfirmed: true,
      failureReason: null,
      generatedAt: new Date('2026-12-18T11:00:05.000Z'),
      updatedAt: new Date('2026-12-18T11:00:05.000Z'),
    };

    const confirmedPdf = await generateReceiptPdfBuffer(baseReceipt);
    expect(confirmedPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(confirmedPdf.length).toBeGreaterThan(500);

    const pendingPdf = await generateReceiptPdfBuffer({
      ...baseReceipt,
      verificationStatus: ReceiptVerificationStatus.PENDING,
      verificationLabel: buildVerificationLabel(ReceiptVerificationStatus.PENDING),
      isConfirmed: false,
      transactionHash: null,
      ledger: null,
      feeCharged: null,
      confirmedAt: null,
      verifiedAt: null,
      failureReason: null,
    });
    expect(pendingPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pendingPdf.length).toBeGreaterThan(500);
  });
});
