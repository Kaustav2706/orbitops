import { PaymentStatus } from '@prisma/client';
import { z } from 'zod';
import { stellarPublicKeySchema } from '../../utils/stellar-address.js';

export const invoiceIdParamSchema = z
  .object({
    invoiceId: z.string().uuid('invoiceId must be a valid UUID'),
  })
  .strict();

export const paymentIdParamSchema = z
  .object({
    paymentId: z.string().uuid('paymentId must be a valid UUID'),
  })
  .strict();

export const verifyPaymentIdParamSchema = z
  .object({
    id: z.string().uuid('Payment ID must be a valid UUID'),
  })
  .strict();

export const listPaymentsQuerySchema = z
  .object({
    invoiceId: z.string().uuid('invoiceId must be a valid UUID').optional(),
    status: z.nativeEnum(PaymentStatus).optional(),
  })
  .strict();

export const preparePaymentSchema = z
  .object({
    sourceWallet: stellarPublicKeySchema,
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const submitPaymentSchema = z
  .object({
    signedXdr: z
      .string()
      .trim()
      .min(10, 'Signed transaction XDR is required')
      .max(20_000, 'Signed transaction XDR exceeds maximum size'),
  })
  .strict();

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
export type PreparePaymentInput = z.infer<typeof preparePaymentSchema>;
export type SubmitPaymentInput = z.infer<typeof submitPaymentSchema>;
