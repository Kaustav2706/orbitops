import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Keypair } from '@stellar/stellar-sdk';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';

interface ApiSuccess<T> {
  success: true;
  data: T;
}

interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

interface AuthResponseData {
  user: { id: string };
  workspaces: Array<{ workspaceId: string }>;
  accessToken: string;
}

interface VendorData {
  id: string;
  workspaceId: string;
  name: string;
  email: string | null;
  contactDetails: string | null;
  walletAddress: string;
  isApproved: boolean;
}

interface InvoiceData {
  id: string;
  workspaceId: string;
  vendorId: string | null;
  invoiceNumber: string | null;
  amount: string | null;
  status: string;
  hasDocument: boolean;
  fileMimeType: string | null;
  fileOriginalName: string | null;
  invoiceFingerprint: string | null;
  fileUrl?: unknown;
}

describe('Vendors & Invoices integration (PostgreSQL)', () => {
  const app = createApp();
  const runId = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  const adminEmail = `m3-admin-${runId}@orbitops.test`;
  const requesterEmail = `m3-req-${runId}@orbitops.test`;
  const otherAdminEmail = `m3-other-${runId}@orbitops.test`;
  const password = 'StrongPassword!2026';

  const vendorWallet1 = Keypair.random().publicKey();
  const vendorWallet2 = Keypair.random().publicKey();

  let adminToken = '';
  let requesterToken = '';
  let otherToken = '';
  let ws1Id = '';
  let ws2Id = '';
  let vendor1Id = '';
  let invoice1Id = '';

  afterAll(async () => {
    if (createdWorkspaceIds.length > 0) {
      await prisma.invoice.deleteMany({
        where: { workspaceId: { in: createdWorkspaceIds } },
      });
      await prisma.vendor.deleteMany({
        where: { workspaceId: { in: createdWorkspaceIds } },
      });
      await prisma.workspace.deleteMany({
        where: { id: { in: createdWorkspaceIds } },
      });
      for (const wsId of createdWorkspaceIds) {
        await fs.rm(path.resolve(env.UPLOAD_DIR, wsId), { recursive: true, force: true });
      }
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('sets up workspaces and roles for vendor/invoice testing', async () => {
    const adminReg = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'M3 Admin',
        email: adminEmail,
        password,
        workspaceName: `M3 WS1 ${runId}`,
      });
    expect(adminReg.status).toBe(201);
    const adminData = (adminReg.body as ApiSuccess<AuthResponseData>).data;
    adminToken = adminData.accessToken;
    ws1Id = adminData.workspaces[0]?.workspaceId ?? '';
    createdUserIds.push(adminData.user.id);
    createdWorkspaceIds.push(ws1Id);

    const reqReg = await request(app).post('/api/auth/register').send({
      name: 'M3 Requester',
      email: requesterEmail,
      password,
    });
    expect(reqReg.status).toBe(201);
    const reqData = (reqReg.body as ApiSuccess<AuthResponseData>).data;
    requesterToken = reqData.accessToken;
    createdUserIds.push(reqData.user.id);
    if (reqData.workspaces[0]?.workspaceId) {
      createdWorkspaceIds.push(reqData.workspaces[0].workspaceId);
    }

    const addReq = await request(app)
      .post(`/api/workspaces/${ws1Id}/members`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: requesterEmail, role: 'REQUESTER' });
    expect(addReq.status).toBe(201);

    const otherReg = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'M3 Other Admin',
        email: otherAdminEmail,
        password,
        workspaceName: `M3 WS2 ${runId}`,
      });
    expect(otherReg.status).toBe(201);
    const otherData = (otherReg.body as ApiSuccess<AuthResponseData>).data;
    otherToken = otherData.accessToken;
    ws2Id = otherData.workspaces[0]?.workspaceId ?? '';
    createdUserIds.push(otherData.user.id);
    createdWorkspaceIds.push(ws2Id);
  });

  it('enforces Stellar StrKey validation, RBAC approval, and workspace isolation on vendors', async () => {
    // Reject invalid Stellar public key
    const invalidKeyRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        name: 'Bad Key Vendor',
        walletAddress: 'NOT_A_STELLAR_KEY',
      });
    expect(invalidKeyRes.status).toBe(400);
    expect((invalidKeyRes.body as ApiFailure).error.code).toBe('VALIDATION_ERROR');

    // Requester creates vendor (starts unapproved)
    const createRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        name: 'Cloud Stellar Supply',
        email: 'billing@cloudstellar.test',
        contactDetails: 'AP Desk +1-555-0100',
        walletAddress: vendorWallet1,
      });
    expect(createRes.status).toBe(201);
    const vendor = (createRes.body as ApiSuccess<VendorData>).data;
    expect(vendor.isApproved).toBe(false);
    vendor1Id = vendor.id;

    // Duplicate wallet in same workspace rejected
    const dupWalletRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        name: 'Duplicate Wallet',
        walletAddress: vendorWallet1,
      });
    expect(dupWalletRes.status).toBe(409);
    expect((dupWalletRes.body as ApiFailure).error.code).toBe('VENDOR_WALLET_EXISTS');

    // Same wallet allowed in WS2
    const ws2VendorRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-workspace-id', ws2Id)
      .send({
        name: 'WS2 Vendor',
        walletAddress: vendorWallet1,
      });
    expect(ws2VendorRes.status).toBe(201);

    // Requester cannot approve vendor
    const reqApproveRes = await request(app)
      .patch(`/api/vendors/${vendor1Id}`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ isApproved: true });
    expect(reqApproveRes.status).toBe(403);
    expect((reqApproveRes.body as ApiFailure).error.code).toBe('INSUFFICIENT_ROLE');

    // Admin approves vendor
    const adminApproveRes = await request(app)
      .patch(`/api/vendors/${vendor1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ isApproved: true });
    expect(adminApproveRes.status).toBe(200);
    expect((adminApproveRes.body as ApiSuccess<VendorData>).data.isApproved).toBe(true);

    // Cross-workspace access blocked
    const crossGet = await request(app)
      .get(`/api/vendors/${vendor1Id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-workspace-id', ws2Id);
    expect(crossGet.status).toBe(404);
  });

  it('creates invoices with exact decimals, blocks cross-workspace vendors, and prevents duplicate fingerprints', async () => {
    // Reject cross-workspace vendor reference
    const ws2VendorRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-workspace-id', ws2Id)
      .send({
        name: 'WS2 Isolated Vendor',
        walletAddress: vendorWallet2,
      });
    const ws2VendorId = (ws2VendorRes.body as ApiSuccess<VendorData>).data.id;

    const crossVendorInvoice = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId: ws2VendorId,
        invoiceNumber: 'INV-CROSS-1',
        amount: '100.00',
      });
    expect(crossVendorInvoice.status).toBe(404);

    // Reject arbitrary status injection and invalid monetary precision
    const badStatusRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId: vendor1Id,
        invoiceNumber: 'INV-BAD-STATUS',
        amount: '10.00',
        status: 'APPROVED',
      });
    expect(badStatusRes.status).toBe(400);

    const badPrecisionRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId: vendor1Id,
        invoiceNumber: 'INV-BAD-PREC',
        amount: '10.12345678',
      });
    expect(badPrecisionRes.status).toBe(400);

    // Create valid manual invoice
    const createRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId: vendor1Id,
        invoiceNumber: 'INV-2026-001',
        amount: '245.1234567',
        currency: 'USD',
        assetCode: 'USDC',
        invoiceDate: '2026-12-01',
        dueDate: '2026-12-31',
        description: 'Annual RPC node credits',
      });
    expect(createRes.status).toBe(201);
    const inv = (createRes.body as ApiSuccess<InvoiceData>).data;
    expect(inv.amount).toBe('245.1234567');
    expect(inv.status).toBe('DRAFT');
    expect(inv.invoiceFingerprint).toBeTruthy();
    expect(inv.fileUrl).toBeUndefined();
    invoice1Id = inv.id;

    // Duplicate invoice in same workspace rejected (even with whitespace/case variation)
    const dupRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId: vendor1Id,
        invoiceNumber: ' inv-2026-001 ',
        amount: '245.1234567',
      });
    expect(dupRes.status).toBe(409);
    expect((dupRes.body as ApiFailure).error.code).toBe('DUPLICATE_INVOICE');

    // Concurrent duplicate submission race handling
    const concurrentPayload = {
      vendorName: 'Concurrent Supplier',
      invoiceNumber: `RACE-${runId}`,
      amount: '99.50',
    };
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', ws1Id)
        .send(concurrentPayload),
      request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', ws1Id)
        .send(concurrentPayload),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Same invoice number & amount allowed in WS2 (no cross-workspace false duplicate)
    const ws2InvRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-workspace-id', ws2Id)
      .send({
        vendorId: ws2VendorId,
        invoiceNumber: 'INV-2026-001',
        amount: '245.1234567',
      });
    expect(ws2InvRes.status).toBe(201);
  });

  it('handles secure private PDF upload, blocks spoofed files, and enforces download isolation', async () => {
    // Reject spoofed PDF
    const spoofRes = await request(app)
      .post(`/api/invoices/${invoice1Id}/upload`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .attach('file', Buffer.from('<html>malicious</html>'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofRes.status).toBe(400);
    expect((spoofRes.body as ApiFailure).error.code).toBe('INVALID_FILE_SIGNATURE');

    // Upload real PDF signature
    const pdfPayload = Buffer.from('%PDF-1.4\n%OrbitOps Invoice PDF\n%%EOF\n');
    const uploadRes = await request(app)
      .post(`/api/invoices/${invoice1Id}/upload`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .attach('file', pdfPayload, {
        filename: '../../evil-path/invoice.pdf',
        contentType: 'application/pdf',
      });
    expect(uploadRes.status).toBe(200);
    const uploadedInv = (uploadRes.body as ApiSuccess<InvoiceData>).data;
    expect(uploadedInv.hasDocument).toBe(true);
    expect(uploadedInv.fileMimeType).toBe('application/pdf');
    expect(uploadedInv.fileOriginalName).toBe('invoice.pdf');
    expect(uploadedInv.fileUrl).toBeUndefined();

    // Authorized member can download private document
    const downloadRes = await request(app)
      .get(`/api/invoices/${invoice1Id}/document`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(downloadRes.body as Buffer, pdfPayload)).toBe(0);

    // Cross-workspace user cannot access invoice or document
    const crossDocRes = await request(app)
      .get(`/api/invoices/${invoice1Id}/document`)
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-workspace-id', ws2Id);
    expect(crossDocRes.status).toBe(404);

    // Static public path exposure is disabled
    const staticProbe = await request(app).get(`/uploads/${ws1Id}/invoice.pdf`);
    expect(staticProbe.status).toBe(404);
  });
});
