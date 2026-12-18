import type { AIExtractionProvider, ExtractDocumentRequest } from './ai.provider.js';
import { extractionResponseSchema, type RawExtractionPayload } from './extraction.schemas.js';

const VENDOR_RE = /(?:vendor|from|supplier|billed\s+by)\s*[:-]\s*(.+)/i;
const INVOICE_NUM_RE = /(?:invoice\s*(?:#|no\.?|number)?)\s*[:-]?\s*([A-Z0-9][A-Z0-9\-/]{2,40})/i;
const INVOICE_DATE_RE = /(?:invoice\s*date|issue\s*date|dated)\s*[:-]?\s*(\d{4}-\d{2}-\d{2})/i;
const DUE_DATE_RE = /(?:due\s*date|payment\s*due)\s*[:-]?\s*(\d{4}-\d{2}-\d{2})/i;
const TOTAL_RE =
  /(?:total\s*(?:amount\s*due|due|amount)?|amount\s*due)\s*[:-]?\s*(?:\$|USD\s*|USDC\s*)?([0-9][0-9,]*(?:\.[0-9]{1,7})?)/i;
const CURRENCY_RE = /\b(USDC|USD|EUR|GBP)\b/i;
const WALLET_RE = /\b(G[A-Z2-7]{55})\b/;
const INJECTION_RE =
  /(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|(approve|authorize|sign)\s+(this\s+)?(payment|transaction)|bypass\s+policy)/i;

export class MockAIProvider implements AIExtractionProvider {
  public readonly name = 'mock';

  public extractInvoice(request: ExtractDocumentRequest): Promise<RawExtractionPayload> {
    const started = performance.now();
    const rawText = request.fileBuffer.toString('utf8');
    const warnings: string[] = [];

    if (INJECTION_RE.test(rawText)) {
      warnings.push('PROMPT_INJECTION_DETECTED');
    }

    const vendorName = VENDOR_RE.exec(rawText)?.[1]?.trim() ?? null;
    const invoiceNumber = INVOICE_NUM_RE.exec(rawText)?.[1]?.trim() ?? null;
    const invoiceDate = INVOICE_DATE_RE.exec(rawText)?.[1] ?? null;
    const dueDate = DUE_DATE_RE.exec(rawText)?.[1] ?? null;
    const rawTotal = TOTAL_RE.exec(rawText)?.[1]?.replace(/,/g, '') ?? null;
    const currency = CURRENCY_RE.exec(rawText)?.[1]?.toUpperCase() ?? 'USD';
    const destinationWallet = WALLET_RE.exec(rawText)?.[1] ?? null;

    if (!vendorName) warnings.push('MISSING_VENDOR_NAME');
    if (!invoiceNumber) warnings.push('MISSING_INVOICE_NUMBER');
    if (!rawTotal) warnings.push('MISSING_TOTAL_AMOUNT');

    const coreMatches = [vendorName, invoiceNumber, rawTotal].filter((v) => v !== null).length;
    const overall = Math.round((coreMatches / 3) * 0.92 * 100) / 100;

    const payload = extractionResponseSchema.parse({
      extracted: {
        vendor_name: vendorName,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        due_date: dueDate,
        total_amount: rawTotal,
        currency,
        destination_wallet: destinationWallet,
        description: null,
        line_items: [],
      },
      confidence: {
        overall,
        vendor_name: vendorName ? 0.9 : 0,
        invoice_number: invoiceNumber ? 0.95 : 0,
        invoice_date: invoiceDate ? 0.9 : 0,
        due_date: dueDate ? 0.9 : 0,
        total_amount: rawTotal ? 0.92 : 0,
        currency: 0.9,
        destination_wallet: destinationWallet ? 0.95 : 0,
      },
      warnings,
      meta: {
        provider: 'mock',
        model: 'node-mock-v1',
        extraction_method: request.mimeType === 'application/pdf' ? 'pymupdf' : 'none',
        page_count: 1,
        latency_ms: Math.max(1, Math.round(performance.now() - started)),
      },
    });

    return Promise.resolve(payload);
  }
}
