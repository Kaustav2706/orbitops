import crypto from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { computeInvoiceFingerprint } from '../../src/modules/invoices/invoice-fingerprint.js';
import {
  detectFileSignature,
  resolvePrivateFilePath,
  validateUploadedFile,
} from '../../src/services/storage/local-storage.service.js';
import { BadRequestError } from '../../src/utils/errors.js';
import { parseAmountToBaseUnits } from '../../src/utils/money.js';
import { isValidStellarPublicKey } from '../../src/utils/stellar-address.js';

function makeMockMulterFile(overrides: Partial<Express.Multer.File>): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'invoice.pdf',
    mimetype: 'application/pdf',
    size: 10,
    buffer: Buffer.from('%PDF-1.4 test'),
    ...overrides,
  } as unknown as Express.Multer.File;
}

describe('Stellar StrKey validation', () => {
  it('accepts valid Ed25519 public keys and rejects invalid/secret keys', () => {
    const kp = Keypair.random();
    expect(isValidStellarPublicKey(kp.publicKey())).toBe(true);
    expect(isValidStellarPublicKey(kp.secret())).toBe(false);
    expect(isValidStellarPublicKey('GINVALIDPUBLICKEY123')).toBe(false);
    expect(isValidStellarPublicKey('')).toBe(false);
  });
});

describe('Document signature validation & path traversal protection', () => {
  it('detects PDF, PNG, JPEG, and WEBP magic bytes', () => {
    expect(detectFileSignature(Buffer.from('%PDF-1.7\n'))).toBe('pdf');
    expect(detectFileSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'png',
    );
    expect(detectFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(
      detectFileSignature(
        Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toBe('webp');
    expect(detectFileSignature(Buffer.from('<html>not a pdf</html>'))).toBeNull();
  });

  it('rejects spoofed signatures, extension mismatches, MIME mismatches, and empty files', () => {
    const valid = validateUploadedFile(makeMockMulterFile({}));
    expect(valid.canonicalExt).toBe('pdf');

    expect(() =>
      validateUploadedFile(
        makeMockMulterFile({
          buffer: Buffer.from('<script>alert(1)</script>'),
        }),
      ),
    ).toThrow(BadRequestError);

    expect(() =>
      validateUploadedFile(
        makeMockMulterFile({
          originalname: 'invoice.png',
          mimetype: 'image/png',
          buffer: Buffer.from('%PDF-1.4 spoof'),
        }),
      ),
    ).toThrow(/does not match detected/i);

    expect(() =>
      validateUploadedFile(
        makeMockMulterFile({
          originalname: 'invoice.pdf',
          mimetype: 'image/png',
          buffer: Buffer.from('%PDF-1.4'),
        }),
      ),
    ).toThrow(/MIME type/i);

    expect(() =>
      validateUploadedFile(
        makeMockMulterFile({
          buffer: Buffer.alloc(0),
        }),
      ),
    ).toThrow(/must not be empty/i);
  });

  it('blocks path traversal in storage keys and allows valid UUID keys', () => {
    const wsId = crypto.randomUUID();
    const fileId = crypto.randomUUID();
    const validPath = resolvePrivateFilePath(`${wsId}/${fileId}.pdf`);
    expect(validPath).toContain(wsId);

    expect(() => resolvePrivateFilePath('../../etc/passwd')).toThrow(BadRequestError);
    expect(() => resolvePrivateFilePath(`../${wsId}/${fileId}.pdf`)).toThrow(BadRequestError);
    expect(() => resolvePrivateFilePath(`${wsId}\\${fileId}.pdf`)).toThrow(BadRequestError);
  });
});

describe('Deterministic invoice fingerprint', () => {
  const wsA = crypto.randomUUID();
  const wsB = crypto.randomUUID();
  const vendorId = crypto.randomUUID();

  it('normalizes whitespace, invoice number case, and exact decimal representation', () => {
    const fp1 = computeInvoiceFingerprint({
      workspaceId: wsA,
      vendorId,
      invoiceNumber: 'inv-2026-001',
      amountBaseUnits: parseAmountToBaseUnits('150.5'),
      currency: 'usd',
      assetCode: 'usdc',
    });

    const fp2 = computeInvoiceFingerprint({
      workspaceId: wsA,
      vendorId,
      invoiceNumber: '  INV-2026-001 ',
      amountBaseUnits: parseAmountToBaseUnits('150.5000000'),
      currency: 'USD',
      assetCode: 'USDC',
    });

    expect(fp1).toBeTruthy();
    expect(fp1).toBe(fp2);
  });

  it('scopes fingerprints strictly to workspaceId', () => {
    const fpA = computeInvoiceFingerprint({
      workspaceId: wsA,
      vendorName: 'Acme Corp',
      invoiceNumber: 'INV-100',
      amountBaseUnits: parseAmountToBaseUnits('500'),
    });

    const fpB = computeInvoiceFingerprint({
      workspaceId: wsB,
      vendorName: 'Acme Corp',
      invoiceNumber: 'INV-100',
      amountBaseUnits: parseAmountToBaseUnits('500'),
    });

    expect(fpA).not.toBe(fpB);
  });

  it('returns null when required identifying fields are missing', () => {
    expect(
      computeInvoiceFingerprint({
        workspaceId: wsA,
        vendorId,
        invoiceNumber: null,
        amountBaseUnits: 10_000_000n,
      }),
    ).toBeNull();
  });
});
