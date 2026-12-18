import { z } from 'zod';
import { parseAmountToBaseUnits } from '../../utils/money.js';
import { stellarPublicKeySchema } from '../../utils/stellar-address.js';

export const checkStellarAccountSchema = z
  .object({
    sourceWallet: stellarPublicKeySchema,
    destinationWallet: stellarPublicKeySchema.optional(),
    amount: z
      .string()
      .trim()
      .refine(
        (v) => {
          try {
            return parseAmountToBaseUnits(v) > 0n;
          } catch {
            return false;
          }
        },
        { message: 'Amount must be a positive decimal string with at most 7 decimals' },
      )
      .optional(),
  })
  .strict();

export type CheckStellarAccountInput = z.infer<typeof checkStellarAccountSchema>;
