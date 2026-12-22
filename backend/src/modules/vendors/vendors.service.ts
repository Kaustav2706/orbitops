import { Prisma, WorkspaceRole } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { CreateVendorInput, ListVendorsQuery, UpdateVendorInput } from './vendors.schemas.js';

export interface VendorDto {
  id: string;
  workspaceId: string;
  name: string;
  email: string | null;
  contactDetails: string | null;
  walletAddress: string;
  isApproved: boolean;
  approvedBy: string | null;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const vendorSelect = {
  id: true,
  workspaceId: true,
  name: true,
  email: true,
  contactDetails: true,
  walletAddress: true,
  isApproved: true,
  approvedBy: true,
  approvedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.VendorSelect;

export async function listVendors(
  workspaceId: string,
  query: ListVendorsQuery,
): Promise<VendorDto[]> {
  const where: Prisma.VendorWhereInput = {
    workspaceId,
  };

  if (query.isApproved !== undefined) {
    where.isApproved = query.isApproved === 'true';
  }

  if (query.search && query.search.length > 0) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { walletAddress: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  return prisma.vendor.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: vendorSelect,
  });
}

export async function createVendor(
  workspaceId: string,
  input: CreateVendorInput,
): Promise<VendorDto> {
  try {
    return await prisma.vendor.create({
      data: {
        workspaceId,
        name: input.name,
        email: input.email ?? null,
        contactDetails: input.contactDetails ?? null,
        walletAddress: input.walletAddress,
        isApproved: false,
      },
      select: vendorSelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError(
        'A vendor with this Stellar wallet address already exists in this workspace',
        'VENDOR_WALLET_EXISTS',
      );
    }
    throw error;
  }
}

export async function getVendorById(workspaceId: string, vendorId: string): Promise<VendorDto> {
  const vendor = await prisma.vendor.findFirst({
    where: {
      id: vendorId,
      workspaceId,
    },
    select: vendorSelect,
  });

  if (!vendor) {
    throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
  }

  return vendor;
}

export async function updateVendor(
  workspaceId: string,
  vendorId: string,
  actorId: string,
  actorRole: WorkspaceRole,
  input: UpdateVendorInput,
): Promise<VendorDto> {
  const existing = await prisma.vendor.findFirst({
    where: {
      id: vendorId,
      workspaceId,
    },
    select: vendorSelect,
  });

  if (!existing) {
    throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
  }

  if (input.isApproved !== undefined && actorRole !== WorkspaceRole.ADMIN) {
    throw new ForbiddenError(
      'Only workspace ADMIN can update vendor approval status',
      'INSUFFICIENT_ROLE',
    );
  }

  const walletChanged =
    input.walletAddress !== undefined && input.walletAddress !== existing.walletAddress;

  if (walletChanged && actorRole !== WorkspaceRole.ADMIN) {
    throw new ForbiddenError(
      'Only workspace ADMIN can modify a vendor Stellar wallet address',
      'INSUFFICIENT_ROLE',
    );
  }

  const data: Prisma.VendorUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.email !== undefined) data.email = input.email;
  if (input.contactDetails !== undefined) data.contactDetails = input.contactDetails;
  if (input.walletAddress !== undefined) data.walletAddress = input.walletAddress;

  if (input.isApproved !== undefined) {
    data.isApproved = input.isApproved;
    data.approvedBy = input.isApproved ? actorId : null;
    data.approvedAt = input.isApproved ? new Date() : null;
  } else if (walletChanged && existing.isApproved) {
    // Rotating a vendor wallet invalidates prior approval unless explicitly re-approved.
    data.isApproved = false;
    data.approvedBy = null;
    data.approvedAt = null;
  }

  try {
    return await prisma.vendor.update({
      where: { id: existing.id },
      data,
      select: vendorSelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError(
        'A vendor with this Stellar wallet address already exists in this workspace',
        'VENDOR_WALLET_EXISTS',
      );
    }
    throw error;
  }
}

export async function deleteVendor(workspaceId: string, vendorId: string): Promise<void> {
  const existing = await prisma.vendor.findFirst({
    where: {
      id: vendorId,
      workspaceId,
    },
    select: {
      id: true,
      _count: {
        select: { invoices: true },
      },
    },
  });

  if (!existing) {
    throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
  }

  if (existing._count.invoices > 0) {
    throw new ConflictError('Cannot delete vendor with associated invoices', 'VENDOR_IN_USE');
  }

  await prisma.vendor.delete({
    where: { id: existing.id },
  });
}
