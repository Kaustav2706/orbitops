import { z } from 'zod';
import { stellarPublicKeySchema } from '../../utils/stellar-address.js';

export const vendorIdParamSchema = z
  .object({
    id: z.string().uuid('Vendor ID must be a valid UUID'),
  })
  .strict();

export const listVendorsQuerySchema = z
  .object({
    isApproved: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(100).optional(),
  })
  .strict();

export const createVendorSchema = z
  .object({
    name: z.string().trim().min(2, 'Vendor name must be at least 2 characters').max(120),
    email: z
      .string()
      .trim()
      .email('Invalid vendor email')
      .max(255)
      .transform((value) => value.toLowerCase())
      .optional(),
    contactDetails: z.string().trim().max(500).optional(),
    walletAddress: stellarPublicKeySchema,
  })
  .strict();

export const updateVendorSchema = z
  .object({
    name: z.string().trim().min(2, 'Vendor name must be at least 2 characters').max(120).optional(),
    email: z
      .string()
      .trim()
      .email('Invalid vendor email')
      .max(255)
      .transform((value) => value.toLowerCase())
      .nullable()
      .optional(),
    contactDetails: z.string().trim().max(500).nullable().optional(),
    walletAddress: stellarPublicKeySchema.optional(),
    isApproved: z.boolean().optional(),
  })
  .strict();

export type ListVendorsQuery = z.infer<typeof listVendorsQuerySchema>;
export type CreateVendorInput = z.infer<typeof createVendorSchema>;
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;
