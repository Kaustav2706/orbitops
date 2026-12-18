import { z } from 'zod';
import { parseAmountToBaseUnits } from '../../utils/money.js';

const decimalStringSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => {
      try {
        parseAmountToBaseUnits(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Monetary field must be an exact decimal string with at most 7 decimal places' },
  );

export const extractedLineItemSchema = z
  .object({
    description: z.string().trim().min(1).max(500),
    quantity: decimalStringSchema.nullable().optional().default(null),
    unit_price: decimalStringSchema.nullable().optional().default(null),
    line_total: decimalStringSchema.nullable().optional().default(null),
  })
  .strict();

export const extractedFieldsSchema = z
  .object({
    vendor_name: z.string().trim().max(200).nullable().optional().default(null),
    invoice_number: z.string().trim().max(100).nullable().optional().default(null),
    invoice_date: z.string().trim().max(32).nullable().optional().default(null),
    due_date: z.string().trim().max(32).nullable().optional().default(null),
    total_amount: decimalStringSchema.nullable().optional().default(null),
    currency: z.string().trim().max(10).nullable().optional().default(null),
    destination_wallet: z.string().trim().max(64).nullable().optional().default(null),
    description: z.string().trim().max(1000).nullable().optional().default(null),
    line_items: z.array(extractedLineItemSchema).optional().default([]),
  })
  .strict();

export const extractionConfidenceSchema = z
  .object({
    overall: z.number().min(0).max(1),
    vendor_name: z.number().min(0).max(1).optional().default(0),
    invoice_number: z.number().min(0).max(1).optional().default(0),
    invoice_date: z.number().min(0).max(1).optional().default(0),
    due_date: z.number().min(0).max(1).optional().default(0),
    total_amount: z.number().min(0).max(1).optional().default(0),
    currency: z.number().min(0).max(1).optional().default(0),
    destination_wallet: z.number().min(0).max(1).optional().default(0),
  })
  .strict();

export const extractionResponseSchema = z
  .object({
    extracted: extractedFieldsSchema,
    confidence: extractionConfidenceSchema,
    warnings: z.array(z.string()).optional().default([]),
    meta: z
      .object({
        provider: z.string().min(1),
        model: z.string().nullable().optional().default(null),
        extraction_method: z.enum(['pymupdf', 'paddleocr', 'rapidocr', 'hybrid', 'none']),
        page_count: z.number().int().min(0),
        latency_ms: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();

export type RawExtractionPayload = z.infer<typeof extractionResponseSchema>;
