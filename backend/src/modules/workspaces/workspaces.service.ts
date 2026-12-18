import { WorkspaceRole } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import type {
  AddMemberInput,
  CreateWorkspaceInput,
  UpdateMemberRoleInput,
} from './workspaces.schemas.js';

export interface WorkspaceListItemDto {
  id: string;
  name: string;
  role: WorkspaceRole;
  joinedAt: Date;
  createdAt: Date;
}

export interface WorkspaceDetailDto {
  id: string;
  name: string;
  role: WorkspaceRole;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  memberCount: number;
  policy: {
    autoApproveLimit: string;
    maxSinglePaymentLimit: string;
    requireApprovalAbove: string;
    allowSelfApproval: boolean;
  } | null;
}

export interface WorkspaceMemberDto {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export async function listUserWorkspaces(userId: string): Promise<WorkspaceListItemDto[]> {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: {
      role: true,
      createdAt: true,
      workspace: {
        select: {
          id: true,
          name: true,
          createdAt: true,
        },
      },
    },
  });

  return memberships.map((m) => ({
    id: m.workspace.id,
    name: m.workspace.name,
    role: m.role,
    joinedAt: m.createdAt,
    createdAt: m.workspace.createdAt,
  }));
}

export async function createWorkspace(
  userId: string,
  input: CreateWorkspaceInput,
): Promise<WorkspaceListItemDto> {
  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: {
        name: input.name,
        createdBy: userId,
        policy: {
          create: {},
        },
        members: {
          create: {
            userId,
            role: WorkspaceRole.ADMIN,
          },
        },
      },
      include: {
        members: {
          where: { userId },
          select: { role: true, createdAt: true },
        },
      },
    });

    const membership = workspace.members[0];
    if (!membership) {
      throw new Error('Failed to create workspace membership');
    }

    return {
      id: workspace.id,
      name: workspace.name,
      role: membership.role,
      joinedAt: membership.createdAt,
      createdAt: workspace.createdAt,
    };
  });
}

export async function getWorkspaceDetails(
  workspaceId: string,
  role: WorkspaceRole,
): Promise<WorkspaceDetailDto> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      createdBy: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { members: true },
      },
      policy: {
        select: {
          autoApproveLimit: true,
          maxSinglePaymentLimit: true,
          requireApprovalAbove: true,
          allowSelfApproval: true,
        },
      },
    },
  });

  if (!workspace) {
    throw new NotFoundError('Workspace not found', 'WORKSPACE_NOT_FOUND');
  }

  return {
    id: workspace.id,
    name: workspace.name,
    role,
    createdBy: workspace.createdBy,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
    memberCount: workspace._count.members,
    policy: workspace.policy
      ? {
          autoApproveLimit: workspace.policy.autoApproveLimit.toString(),
          maxSinglePaymentLimit: workspace.policy.maxSinglePaymentLimit.toString(),
          requireApprovalAbove: workspace.policy.requireApprovalAbove.toString(),
          allowSelfApproval: workspace.policy.allowSelfApproval,
        }
      : null,
  };
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberDto[]> {
  return prisma.workspaceMember.findMany({
    where: { workspaceId },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: {
      id: true,
      workspaceId: true,
      userId: true,
      role: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}

export async function addWorkspaceMember(
  workspaceId: string,
  input: AddMemberInput,
): Promise<WorkspaceMemberDto> {
  const targetUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, name: true, email: true },
  });

  if (!targetUser) {
    throw new NotFoundError('Target user not found', 'USER_NOT_FOUND');
  }

  const existingMember = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId: targetUser.id,
      },
    },
    select: { id: true },
  });

  if (existingMember) {
    throw new ConflictError('User is already a member of this workspace', 'MEMBER_ALREADY_EXISTS');
  }

  return prisma.workspaceMember.create({
    data: {
      workspaceId,
      userId: targetUser.id,
      role: input.role,
    },
    select: {
      id: true,
      workspaceId: true,
      userId: true,
      role: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberId: string,
  input: UpdateMemberRoleInput,
): Promise<WorkspaceMemberDto> {
  return prisma.$transaction(async (tx) => {
    const member = await tx.workspaceMember.findFirst({
      where: {
        id: memberId,
        workspaceId,
      },
      select: {
        id: true,
        role: true,
      },
    });

    if (!member) {
      throw new NotFoundError('Workspace member not found', 'MEMBER_NOT_FOUND');
    }

    if (member.role === WorkspaceRole.ADMIN && input.role !== WorkspaceRole.ADMIN) {
      const adminCount = await tx.workspaceMember.count({
        where: {
          workspaceId,
          role: WorkspaceRole.ADMIN,
        },
      });
      if (adminCount <= 1) {
        throw new BadRequestError(
          'Workspace must retain at least one ADMIN member',
          'LAST_ADMIN_REQUIRED',
        );
      }
    }

    return tx.workspaceMember.update({
      where: { id: member.id },
      data: { role: input.role },
      select: {
        id: true,
        workspaceId: true,
        userId: true,
        role: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  });
}

export async function removeWorkspaceMember(workspaceId: string, memberId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const member = await tx.workspaceMember.findFirst({
      where: {
        id: memberId,
        workspaceId,
      },
      select: {
        id: true,
        role: true,
      },
    });

    if (!member) {
      throw new NotFoundError('Workspace member not found', 'MEMBER_NOT_FOUND');
    }

    if (member.role === WorkspaceRole.ADMIN) {
      const adminCount = await tx.workspaceMember.count({
        where: {
          workspaceId,
          role: WorkspaceRole.ADMIN,
        },
      });
      if (adminCount <= 1) {
        throw new BadRequestError(
          'Workspace must retain at least one ADMIN member',
          'LAST_ADMIN_REQUIRED',
        );
      }
    }

    await tx.workspaceMember.delete({
      where: { id: member.id },
    });
  });
}
