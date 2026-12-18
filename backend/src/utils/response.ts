import type { Response } from 'express';

export interface SuccessEnvelope<T = unknown, M = Record<string, unknown>> {
  success: true;
  data: T;
  meta?: M;
}

export interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

export function sendSuccess(
  res: Response,
  data: unknown,
  statusCode = 200,
  meta?: Record<string, unknown>,
): Response {
  const payload: SuccessEnvelope =
    meta !== undefined ? { success: true, data, meta } : { success: true, data };
  return res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
  requestId?: string,
): Response {
  const errorBody: ErrorEnvelope['error'] =
    details !== undefined ? { code, message, details } : { code, message };

  const payload: ErrorEnvelope =
    requestId !== undefined
      ? { success: false, error: errorBody, requestId }
      : { success: false, error: errorBody };

  return res.status(statusCode).json(payload);
}
