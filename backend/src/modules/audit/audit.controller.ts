import type { Request, Response } from 'express';
import { ForbiddenError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type { ListAuditEventsQuery } from './audit.schemas.js';
import { listAuditEvents } from './audit.service.js';

export async function listAuditEventsHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const query = req.query as unknown as ListAuditEventsQuery;
  const result = await listAuditEvents(req.workspace.id, query);
  sendSuccess(res, result, 200);
}
