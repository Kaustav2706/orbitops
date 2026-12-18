import { env } from '../../config/env.js';
import {
  AIExtractionUpstreamError,
  type AIExtractionProvider,
  type ExtractDocumentRequest,
} from './ai.provider.js';
import { extractionResponseSchema, type RawExtractionPayload } from './extraction.schemas.js';

export interface FastApiClientOptions {
  baseUrl?: string;
  sharedSecret?: string;
  timeoutMs?: number;
}

export class FastApiAIProvider implements AIExtractionProvider {
  public readonly name = 'fastapi';
  private readonly baseUrl: string;
  private readonly sharedSecret: string;
  private readonly timeoutMs: number;

  constructor(options: FastApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? env.AI_SERVICE_URL).replace(/\/+$/, '');
    this.sharedSecret = options.sharedSecret ?? env.AI_SERVICE_SECRET;
    this.timeoutMs = options.timeoutMs ?? env.AI_SERVICE_TIMEOUT_MS;
  }

  public async extractInvoice(request: ExtractDocumentRequest): Promise<RawExtractionPayload> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const form = new FormData();
      const blobBytes = Uint8Array.from(request.fileBuffer);
      const blob = new Blob([blobBytes], { type: request.mimeType });
      form.append('file', blob, request.originalName);
      form.append('invoice_id', request.invoiceId);
      form.append('mime_type', request.mimeType);

      const headers: Record<string, string> = {
        'X-Internal-Service-Key': this.sharedSecret,
      };
      if (request.requestId) {
        headers['X-Request-Id'] = request.requestId;
      }

      const response = await fetch(`${this.baseUrl}/internal/v1/extract-invoice`, {
        method: 'POST',
        headers,
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        let upstreamCode = 'AI_SERVICE_ERROR';
        let upstreamMessage = `AI extraction service failed with HTTP ${response.status.toString()}`;
        try {
          const errJson = (await response.json()) as {
            error?: { code?: string; message?: string };
            detail?: { code?: string; message?: string };
          };
          upstreamCode = errJson.error?.code ?? errJson.detail?.code ?? upstreamCode;
          upstreamMessage = errJson.error?.message ?? errJson.detail?.message ?? upstreamMessage;
        } catch {
          // Ignore non-JSON error body from upstream.
        }

        const mappedStatus = response.status === 504 ? 504 : response.status === 413 ? 400 : 502;
        throw new AIExtractionUpstreamError(upstreamCode, upstreamMessage, mappedStatus);
      }

      let rawJson: unknown;
      try {
        rawJson = await response.json();
      } catch {
        throw new AIExtractionUpstreamError(
          'MALFORMED_AI_RESPONSE',
          'AI service returned non-JSON response',
          502,
        );
      }

      const parsed = extractionResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        throw new AIExtractionUpstreamError(
          'MALFORMED_AI_RESPONSE',
          'AI service response failed schema validation',
          502,
        );
      }

      return parsed.data;
    } catch (error) {
      if (error instanceof AIExtractionUpstreamError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AIExtractionUpstreamError(
          'AI_SERVICE_TIMEOUT',
          `AI extraction service timed out after ${this.timeoutMs.toString()}ms`,
          504,
        );
      }
      throw new AIExtractionUpstreamError(
        'AI_SERVICE_UNAVAILABLE',
        'Unable to reach AI extraction service',
        503,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
