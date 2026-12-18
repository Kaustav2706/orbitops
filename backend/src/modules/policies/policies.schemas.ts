import { z } from 'zod';
import { parseAmountToBaseUnits } from '../../utils/money.js';

const nonNegativeDecimalSchema = z
  .string()
  .trim()
  .min(1, 'Amount is required')
  .refine(
    (value) => {
      try {
        return parseAmountToBaseUnits(value) >= 0n;
      } catch {
        return false;
      }
    },
    { message: 'Must be a non-negative decimal string with at most 7 decimal places' },
  );

const positiveDecimalSchema = z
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
    { message: 'Must be a positive decimal string with at most 7 decimal places' },
  );

export const updateWorkspacePolicySchema = z
  .object({
    maxSinglePaymentLimit: positiveDecimalSchema,
    requireApprovalAbove: nonNegativeDecimalSchema,
    autoApproveLimit: nonNegativeDecimalSchema.default('0'),
    allowSelfApproval: z.boolean().default(false),
    requireApprovedVendor: z.boolean().default(true),
    requireCompleteExtraction: z.boolean().default(true),
    minApprovers: z.number().int().min(1).max(10).default(1),
    allowedCurrencies: z
      .array(
        z
          .string()
          .trim()
          .min(3)
          .max(10)
          .transform((v) => v.toUpperCase()),
      )
      .min(1)
      .max(20)
      .nullable()
      .optional(),
    allowedAssetCodes: z
      .array(
        z
          .string()
          .trim()
          .min(2)
          .max(12)
          .transform((v) => v.toUpperCase()),
      )
      .min(1)
      .max(10)
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const maxLimit = parseAmountToBaseUnits(data.maxSinglePaymentLimit);
    const approvalAbove = parseAmountToBaseUnits(data.requireApprovalAbove);
    const autoLimit = parseAmountToBaseUnits(data.autoApproveLimit);

    if (autoLimit > approvalAbove) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['autoApproveLimit'],
        message: 'autoApproveLimit cannot exceed requireApprovalAbove',
      });
    }
    if (approvalAbove > maxLimit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['requireApprovalAbove'],
        message: 'requireApprovalAbove cannot exceed maxSinglePaymentLimit',
      });
    }
  });

export type UpdateWorkspacePolicyInput = z.infer<typeof updateWorkspacePolicySchema>;
