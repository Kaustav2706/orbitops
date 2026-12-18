import type { Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type { CreateVendorInput, ListVendorsQuery, UpdateVendorInput } from './vendors.schemas.js';
import {
  createVendor,
  deleteVendor,
  getVendorById,
  listVendors,
  updateVendor,
} from './vendors.service.js';

export async function listVendorsHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const query = req.query as unknown as ListVendorsQuery;
  const vendors = await listVendors(req.workspace.id, query);
  sendSuccess(res, vendors, 200);
}

export async function createVendorHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const input = req.body as CreateVendorInput;
  const vendor = await createVendor(req.workspace.id, input);
  sendSuccess(res, vendor, 201);
}

export async function getVendorHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const vendorId = req.params['id'] ?? '';
  const vendor = await getVendorById(req.workspace.id, vendorId);
  sendSuccess(res, vendor, 200);
}

export async function updateVendorHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const vendorId = req.params['id'] ?? '';
  const input = req.body as UpdateVendorInput;
  const vendor = await updateVendor(
    req.workspace.id,
    vendorId,
    req.user.id,
    req.workspace.role,
    input,
  );
  sendSuccess(res, vendor, 200);
}

export async function deleteVendorHandler(req: Request, res: Response): Promise<void> {
  if (!req.workspace) {
    throw new ForbiddenError('Workspace access required', 'WORKSPACE_ACCESS_DENIED');
  }
  const vendorId = req.params['id'] ?? '';
  await deleteVendor(req.workspace.id, vendorId);
  sendSuccess(res, { deleted: true }, 200);
}
