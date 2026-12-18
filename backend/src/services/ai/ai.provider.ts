import type { RawExtractionPayload } from './extraction.schemas.js';

export interface ExtractDocumentRequest {
  invoiceId: string;
  fileBuffer: Buffer;
  mimeType: string;
  originalName: string;
  requestId?: string;
}

export interface AIExtractionProvider {
  readonly name: string;
  extractInvoice(request: ExtractDocumentRequest): Promise<RawExtractionPayload>;
}

export class AIExtractionUpstreamError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 502) {
    super(message);
    this.name = 'AIExtractionUpstreamError';
    this.code = code;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
