import { WorkspaceRole } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../utils/errors.js';
import { signAccessToken } from '../../utils/jwt.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';

// Precomputed Argon2id dummy hash to mitigate user-enumeration timing side channels on unknown emails.
const DUMMY_ARGON2ID_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$c29tZXNhbHQxMjM0NTY3OA$R8w2e7X8h6K8rJ7G1qR9kQ4x2p0sN8v7w6x5y4z3A2B';

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkspaceSummaryDto {
  workspaceId: string;
  name: string;
  role: WorkspaceRole;
  joinedAt: Date;
}

export interface AuthSessionResult {
  user: PublicUserDto;
  workspaces: WorkspaceSummaryDto[];
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
}

export async function registerUser(input: RegisterInput): Promise<AuthSessionResult> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await hashPassword(input.password);
  const defaultWorkspaceName = input.workspaceName ?? `${input.name}'s Workspace`;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const workspace = await tx.workspace.create({
      data: {
        name: defaultWorkspaceName,
        createdBy: user.id,
        policy: {
          create: {},
        },
        members: {
          create: {
            userId: user.id,
            role: WorkspaceRole.ADMIN,
          },
        },
      },
      include: {
        members: {
          where: { userId: user.id },
          select: { role: true, createdAt: true },
        },
      },
    });

    const membership = workspace.members[0];
    if (!membership) {
      throw new Error('Failed to create initial workspace membership');
    }

    return {
      user,
      workspace: {
        workspaceId: workspace.id,
        name: workspace.name,
        role: membership.role,
        joinedAt: membership.createdAt,
      },
    };
  });

  const accessToken = signAccessToken({
    userId: created.user.id,
    email: created.user.email,
  });

  return {
    user: created.user,
    workspaces: [created.workspace],
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
  };
}

export async function loginUser(input: LoginInput): Promise<AuthSessionResult> {
  const userRecord = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!userRecord) {
    await verifyPassword(DUMMY_ARGON2ID_HASH, input.password);
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const passwordMatches = await verifyPassword(userRecord.passwordHash, input.password);
  if (!passwordMatches) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: userRecord.id },
    orderBy: { createdAt: 'asc' },
    select: {
      role: true,
      createdAt: true,
      workspace: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  const accessToken = signAccessToken({
    userId: userRecord.id,
    email: userRecord.email,
  });

  return {
    user: {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      createdAt: userRecord.createdAt,
      updatedAt: userRecord.updatedAt,
    },
    workspaces: memberships.map((m) => ({
      workspaceId: m.workspace.id,
      name: m.workspace.name,
      role: m.role,
      joinedAt: m.createdAt,
    })),
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
  };
}

export async function getCurrentUserProfile(userId: string): Promise<{
  user: PublicUserDto;
  workspaces: WorkspaceSummaryDto[];
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      updatedAt: true,
      memberships: {
        orderBy: { createdAt: 'asc' },
        select: {
          role: true,
          createdAt: true,
          workspace: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });

  if (!user) {
    throw new NotFoundError('User not found', 'USER_NOT_FOUND');
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    workspaces: user.memberships.map((m) => ({
      workspaceId: m.workspace.id,
      name: m.workspace.name,
      role: m.role,
      joinedAt: m.createdAt,
    })),
  };
}
