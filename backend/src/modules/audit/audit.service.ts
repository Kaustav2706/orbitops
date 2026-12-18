import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { parseFilterBoundaryDate, type ListAuditEventsQuery } from './audit.schemas.js';

export type AuditDbClient = PrismaClient | Prisma.TransactionClient;

const REDACTED_KEYS: ReadonlySet<string> = new Set([
  'password',
  'passwordhash',
  'secret',
  'jwtsecret',
  'token',
  'accesstoken',
  'apikey',
  'privatekey',
  'seedphrase',
  'signedxdr',
  'rawtext',
  'filebuffer',
]);

function sanitizeMetadata(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) {
    return value ?? null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeMetadata(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export interface RecordAuditEventInput {
  workspaceId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

export interface AuditEventDto {
  id: string;
  workspaceId: string;
  actorId: string | null;
  actor: {
    id: string;
    name: string;
    email: string;
  } | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: unknown;
  createdAt: Date;
}

export interface ListAuditEventsResult {
  items: AuditEventDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

/**
 * Append-only audit event recorder.
 * Never logs secrets, tokens, private keys, or raw document payloads.
 */
export async function recordAuditEvent(
  db: AuditDbClient,
  input: RecordAuditEventInput,
): Promise<{ id: string }> {
  const sanitized = input.metadata
    ? (sanitizeMetadata(input.metadata) as Prisma.InputJsonValue)
    : undefined;

  return db.auditEvent.create({
    data: {
      workspaceId: input.workspaceId,
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(sanitized !== undefined ? { metadata: sanitized } : {}),
    },
    select: { id: true },
  });
}

/**
 * Workspace-scoped, read-only audit event query with stable deterministic pagination.
 */
export async function listAuditEvents(
  workspaceId: string,
  query: ListAuditEventsQuery,
): Promise<ListAuditEventsResult> {
  const where: Prisma.AuditEventWhereInput = {
    workspaceId,
  };

  if (query.action !== undefined) {
    where.action = query.action;
  }
  if (query.entityType !== undefined) {
    where.entityType = query.entityType;
  }
  if (query.entityId !== undefined) {
    where.entityId = query.entityId;
  }
  if (query.actorId !== undefined) {
    where.actorId = query.actorId;
  }
  if (query.from !== undefined || query.to !== undefined) {
    where.createdAt = {
      ...(query.from !== undefined ? { gte: parseFilterBoundaryDate(query.from, 'start') } : {}),
      ...(query.to !== undefined ? { lte: parseFilterBoundaryDate(query.to, 'end') } : {}),
    };
  }

  const page = query.page;
  const limit = query.limit;
  const skip = (page - 1) * limit;
  const direction = query.order;

  const [total, rows] = await prisma.$transaction([
    prisma.auditEvent.count({ where }),
    prisma.auditEvent.findMany({
      where,
      orderBy: [{ createdAt: direction }, { id: direction }],
      skip,
      take: limit,
      select: {
        id: true,
        workspaceId: true,
        actorId: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
        createdAt: true,
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    items: rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspaceId,
      actorId: row.actorId,
      actor: row.actor,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      metadata: row.metadata,
      createdAt: row.createdAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}
