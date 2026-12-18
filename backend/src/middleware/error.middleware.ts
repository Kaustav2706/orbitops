import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { sendError } from '../utils/response.js';

function getRequestId(req: Request): string | undefined {
  const raw = req.id;
  if (typeof raw === 'string' || typeof raw === 'number') {
    return String(raw);
  }
  return undefined;
}

export function notFoundHandler(req: Request, res: Response): void {
  sendError(
    res,
    404,
    'ROUTE_NOT_FOUND',
    `Cannot ${req.method} ${req.originalUrl}`,
    undefined,
    getRequestId(req),
  );
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = getRequestId(req);

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId, path: req.originalUrl }, err.message);
    } else {
      logger.warn({ code: err.code, requestId, path: req.originalUrl }, err.message);
    }
    sendError(res, err.statusCode, err.code, err.message, err.details, requestId);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    }));
    sendError(res, 400, 'VALIDATION_ERROR', 'Request validation failed', details, requestId);
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(
        res,
        400,
        'FILE_TOO_LARGE',
        `Uploaded file exceeds maximum allowed size of ${env.MAX_UPLOAD_MB.toString()} MB`,
        undefined,
        requestId,
      );
      return;
    }
    sendError(res, 400, 'INVALID_FILE_UPLOAD', err.message, { multerCode: err.code }, requestId);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      sendError(
        res,
        409,
        'UNIQUE_CONSTRAINT_VIOLATION',
        'A record with the same unique identifier already exists',
        { target: err.meta?.['target'] },
        requestId,
      );
      return;
    }
    if (err.code === 'P2025') {
      sendError(
        res,
        404,
        'RECORD_NOT_FOUND',
        'Requested record was not found',
        undefined,
        requestId,
      );
      return;
    }
    logger.error({ err, prismaCode: err.code, requestId }, 'Prisma request error');
    sendError(res, 500, 'DATABASE_ERROR', 'Database operation failed', undefined, requestId);
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: unknown }).type === 'entity.parse.failed'
  ) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body', undefined, requestId);
    return;
  }

  logger.error({ err, requestId, path: req.originalUrl }, 'Unhandled error');
  const message =
    env.NODE_ENV === 'production'
      ? 'An unexpected internal error occurred'
      : err instanceof Error
        ? err.message
        : 'Unknown error';

  sendError(res, 500, 'INTERNAL_SERVER_ERROR', message, undefined, requestId);
}
