import { InvoiceStatus } from '@prisma/client';
import { z } from 'zod';
import { parseAmountToBaseUnits } from '../../utils/money.js';
import { stellarPublicKeySchema } from '../../utils/stellar-address.js';

const isoDateOrDateTimeSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/.test(value)) {
        return false;
      }
      const parsed = new Date(value);
      return !Number.isNaN(parsed.getTime());
    },
    { message: 'Must be a valid ISO date (YYYY-MM-DD) or ISO-8601 datetime' },
  );

export const positiveDecimalAmountSchema = z
  .string()
  .trim()
  .min(1, 'Amount is required')
  .refine(
    (value) => {
      try {
        return parseAmountToBaseUnits(value) > 0n;
      } catch {
        return false;
      }
    },
    {
      message: 'Amount must be a positive decimal string with at most 7 decimal places',
    },
  );

export const invoiceIdParamSchema = z
  .object({
    id: z.string().uuid('Invoice ID must be a valid UUID'),
  })
  .strict();

export const listInvoicesQuerySchema = z
  .object({
    status: z.nativeEnum(InvoiceStatus).optional(),
    vendorId: z.string().uuid('vendorId must be a valid UUID').optional(),
  })
  .strict();

export const createInvoiceSchema = z
  .object({
    vendorId: z.string().uuid('vendorId must be a valid UUID').optional(),
    vendorName: z.string().trim().min(1).max(120).optional(),
    invoiceNumber: z.string().trim().min(1).max(80).optional(),
    amount: positiveDecimalAmountSchema.optional(),
    currency: z
      .string()
      .trim()
      .min(3)
      .max(10)
      .transform((value) => value.toUpperCase())
      .default('USD'),
    assetCode: z
      .string()
      .trim()
      .min(2)
      .max(12)
      .transform((value) => value.toUpperCase())
      .default('USDC'),
    destinationWallet: stellarPublicKeySchema.optional(),
    invoiceDate: isoDateOrDateTimeSchema.optional(),
    dueDate: isoDateOrDateTimeSchema.optional(),
    description: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.invoiceDate && data.dueDate) {
      if (new Date(data.dueDate).getTime() < new Date(data.invoiceDate).getTime()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueDate'],
          message: 'dueDate cannot be earlier than invoiceDate',
        });
      }
    }
  });

export const updateInvoiceSchema = z
  .object({
    vendorId: z.string().uuid('vendorId must be a valid UUID').nullable().optional(),
    vendorName: z.string().trim().min(1).max(120).nullable().optional(),
    invoiceNumber: z.string().trim().min(1).max(80).nullable().optional(),
    amount: positiveDecimalAmountSchema.nullable().optional(),
    currency: z
      .string()
      .trim()
      .min(3)
      .max(10)
      .transform((value) => value.toUpperCase())
      .optional(),
    assetCode: z
      .string()
      .trim()
      .min(2)
      .max(12)
      .transform((value) => value.toUpperCase())
      .optional(),
    destinationWallet: stellarPublicKeySchema.nullable().optional(),
    invoiceDate: isoDateOrDateTimeSchema.nullable().optional(),
    dueDate: isoDateOrDateTimeSchema.nullable().optional(),
    description: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.invoiceDate && data.dueDate) {
      if (new Date(data.dueDate).getTime() < new Date(data.invoiceDate).getTime()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueDate'],
          message: 'dueDate cannot be earlier than invoiceDate',
        });
      }
    }
  });

export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;

export const extractInvoiceSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
    force: z.boolean().optional().default(false),
  })
  .strict()
  .optional()
  .default({});

export type ExtractInvoiceInput = z.infer<typeof extractInvoiceSchema>;
