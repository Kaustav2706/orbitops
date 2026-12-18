import { WorkspaceRole } from '@prisma/client';
import { z } from 'zod';

export const workspaceIdParamSchema = z
  .object({
    workspaceId: z.string().uuid('workspaceId must be a valid UUID'),
  })
  .strict();

export const memberParamsSchema = z
  .object({
    workspaceId: z.string().uuid('workspaceId must be a valid UUID'),
    memberId: z.string().uuid('memberId must be a valid UUID'),
  })
  .strict();

export const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(100),
  })
  .strict();

export const addMemberSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Valid user email is required')
      .max(255)
      .transform((value) => value.toLowerCase()),
    role: z.nativeEnum(WorkspaceRole),
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    role: z.nativeEnum(WorkspaceRole),
  })
  .strict();

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
