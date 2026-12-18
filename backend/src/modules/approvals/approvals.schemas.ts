import { ApprovalStatus } from '@prisma/client';
import { z } from 'zod';

export const approvalIdParamSchema = z
  .object({
    id: z.string().uuid('Approval request ID must be a valid UUID'),
  })
  .strict();

export const listApprovalsQuerySchema = z
  .object({
    invoiceId: z.string().uuid('invoiceId must be a valid UUID').optional(),
    status: z.nativeEnum(ApprovalStatus).optional(),
  })
  .strict();

export const approveRequestSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .optional()
  .default({});

export const rejectRequestSchema = z
  .object({
    reason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').max(500),
  })
  .strict();

export type ListApprovalsQuery = z.infer<typeof listApprovalsQuerySchema>;
export type ApproveRequestInput = z.infer<typeof approveRequestSchema>;
export type RejectRequestInput = z.infer<typeof rejectRequestSchema>;
