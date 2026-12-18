import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { AIExtractionUpstreamError } from '../../src/services/ai/ai.provider.js';
import { extractionResponseSchema } from '../../src/services/ai/extraction.schemas.js';
import { FastApiAIProvider } from '../../src/services/ai/fastapi-ai.client.js';

describe('AI extraction Zod validation & FastApiAIProvider', () => {
  let server: http.Server | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => {
        server?.close(() => {
          resolve();
        });
      });
      server = null;
    }
  });

  it('validates exact decimal strings and rejects floating-point numbers or >7 decimals', () => {
    const valid = extractionResponseSchema.parse({
      extracted: {
        vendor_name: 'Cloud Co',
        invoice_number: 'INV-100',
        total_amount: '125.1234567',
        currency: 'USDC',
      },
      confidence: { overall: 0.9 },
      warnings: [],
      meta: {
        provider: 'mock',
        model: null,
        extraction_method: 'pymupdf',
        page_count: 1,
        latency_ms: 15,
      },
    });
    expect(valid.extracted.total_amount).toBe('125.1234567');

    expect(() =>
      extractionResponseSchema.parse({
        extracted: { total_amount: 125.5 },
        confidence: { overall: 0.9 },
        meta: {
          provider: 'mock',
          extraction_method: 'pymupdf',
          page_count: 1,
          latency_ms: 10,
        },
      }),
    ).toThrow();

    expect(() =>
      extractionResponseSchema.parse({
        extracted: { total_amount: '1.12345678' },
        confidence: { overall: 0.9 },
        meta: {
          provider: 'mock',
          extraction_method: 'pymupdf',
          page_count: 1,
          latency_ms: 10,
        },
      }),
    ).toThrow();
  });

  it('sends internal service key header and handles valid FastAPI response', async () => {
    let seenKey = '';
    server = http.createServer((req, res) => {
      seenKey = String(req.headers['x-internal-service-key'] ?? '');
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          extracted: {
            vendor_name: 'Stellar Node Ops',
            invoice_number: 'INV-77',
            total_amount: '500.00',
            currency: 'USDC',
            line_items: [],
          },
          confidence: { overall: 0.95 },
          warnings: [],
          meta: {
            provider: 'mock',
            model: 'deterministic-parser-v1',
            extraction_method: 'pymupdf',
            page_count: 1,
            latency_ms: 12,
          },
        }),
      );
    });

    await new Promise<void>((resolve) => {
      server?.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const provider = new FastApiAIProvider({
      baseUrl: `http://127.0.0.1:${port.toString()}`,
      sharedSecret: 'secret-key-at-least-32-characters-long',
      timeoutMs: 3000,
    });

    const result = await provider.extractInvoice({
      invoiceId: 'inv-1',
      fileBuffer: Buffer.from('%PDF-1.4\nVendor: Stellar Node Ops'),
      mimeType: 'application/pdf',
      originalName: 'invoice.pdf',
      requestId: 'req-abc',
    });

    expect(seenKey).toBe('secret-key-at-least-32-characters-long');
    expect(result.extracted.total_amount).toBe('500.00');
  });

  it('maps timeouts, malformed responses, and unreachable FastAPI service cleanly', async () => {
    // 1. Timeout server
    server = http.createServer((_req, _res) => {
      // Intentionally never respond to trigger AbortController timeout
    });
    await new Promise<void>((resolve) => {
      server?.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const timeoutProvider = new FastApiAIProvider({
      baseUrl: `http://127.0.0.1:${port.toString()}`,
      sharedSecret: 'secret-key-at-least-32-characters-long',
      timeoutMs: 150,
    });

    await expect(
      timeoutProvider.extractInvoice({
        invoiceId: 'inv-timeout',
        fileBuffer: Buffer.from('%PDF-1.4'),
        mimeType: 'application/pdf',
        originalName: 'slow.pdf',
      }),
    ).rejects.toMatchObject({
      code: 'AI_SERVICE_TIMEOUT',
      statusCode: 504,
    });

    await new Promise<void>((resolve) => {
      server?.close(() => {
        resolve();
      });
    });

    // 2. Malformed JSON server
    server = http.createServer((_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end('{bad-json');
    });
    await new Promise<void>((resolve) => {
      server?.listen(0, '127.0.0.1', resolve);
    });
    const addr2 = server.address();
    const port2 = typeof addr2 === 'object' && addr2 ? addr2.port : 0;

    const malformedProvider = new FastApiAIProvider({
      baseUrl: `http://127.0.0.1:${port2.toString()}`,
      sharedSecret: 'secret-key-at-least-32-characters-long',
      timeoutMs: 2000,
    });

    await expect(
      malformedProvider.extractInvoice({
        invoiceId: 'inv-bad',
        fileBuffer: Buffer.from('%PDF-1.4'),
        mimeType: 'application/pdf',
        originalName: 'bad.pdf',
      }),
    ).rejects.toBeInstanceOf(AIExtractionUpstreamError);

    // 3. Unreachable server
    const closedPort = port2;
    await new Promise<void>((resolve) => {
      server?.close(() => {
        resolve();
      });
    });
    server = null;

    const downProvider = new FastApiAIProvider({
      baseUrl: `http://127.0.0.1:${closedPort.toString()}`,
      sharedSecret: 'secret-key-at-least-32-characters-long',
      timeoutMs: 2000,
    });

    await expect(
      downProvider.extractInvoice({
        invoiceId: 'inv-down',
        fileBuffer: Buffer.from('%PDF-1.4'),
        mimeType: 'application/pdf',
        originalName: 'down.pdf',
      }),
    ).rejects.toMatchObject({
      code: 'AI_SERVICE_UNAVAILABLE',
      statusCode: 503,
    });
  });
});
