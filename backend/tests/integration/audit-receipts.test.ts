import crypto from 'node:crypto';
import { PaymentStatus, ReceiptVerificationStatus } from '@prisma/client';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { stellarConfig } from '../../src/config/stellar.config.js';
import {
  prepareInvoicePayment,
  submitPreparedPayment,
  verifyPaymentSettlement,
} from '../../src/modules/payments/payments.service.js';
import type {
  StellarAccountSnapshot,
  StellarGateway,
  StellarLedgerTransactionResult,
} from '../../src/modules/stellar/stellar.types.js';
import { parseAmountToBaseUnits } from '../../src/utils/money.js';

interface ApiSuccess<T> {
  success: true;
  data: T;
}

interface AuthResponseData {
  user: { id: string };
  workspaces: Array<{ workspaceId: string }>;
  accessToken: string;
}

function makeGatewayMock(options: {
  sourceKp: Keypair;
  destKp: Keypair;
  txHash: string;
  ledger?: number;
  amountDecimal?: string;
}): StellarGateway {
  return {
    verifyConfiguredUsdcAsset: () =>
      Promise.resolve({
        verified: true,
        assetCode: stellarConfig.usdcAssetCode,
        issuer: stellarConfig.usdcIssuer,
      }),
    loadAccountSnapshot: (publicKey: string): Promise<StellarAccountSnapshot> =>
      Promise.resolve({
        publicKey,
        exists: true,
        sequenceNumber: '700',
        xlmBalanceBaseUnits: parseAmountToBaseUnits('100'),
        xlmAvailableForFeeBaseUnits: parseAmountToBaseUnits('90'),
        usdcTrustline: {
          exists: true,
          isAuthorized: true,
          balanceBaseUnits: parseAmountToBaseUnits('5000'),
          availableToSendBaseUnits: parseAmountToBaseUnits('5000'),
          availableToReceiveBaseUnits: parseAmountToBaseUnits('100000'),
        },
        signers: [{ key: publicKey, weight: 1, type: 'ed25519_public_key' }],
        thresholds: { low: 0, med: 0, high: 0 },
      }),
    fetchSuggestedFeeBaseUnits: () => Promise.resolve(100),
    submitSignedTransaction: () =>
      Promise.resolve({
        outcome: 'SUBMITTED',
        hash: options.txHash,
        ledger: options.ledger ?? 555001,
        successful: true,
      }),
    verifyTransactionOnLedger: (): Promise<StellarLedgerTransactionResult> =>
      Promise.resolve({
        found: true,
        successful: true,
        hash: options.txHash,
        ledger: options.ledger ?? 555001,
        createdAt: new Date().toISOString(),
        sourceAccount: options.sourceKp.publicKey(),
        feeCharged: '100',
        operations: [
          {
            type: 'payment',
            from: options.sourceKp.publicKey(),
            to: options.destKp.publicKey(),
            assetCode: stellarConfig.usdcAssetCode,
            assetIssuer: stellarConfig.usdcIssuer,
            amountBaseUnits: parseAmountToBaseUnits(options.amountDecimal ?? '30.0000000'),
          },
        ],
      }),
  };
}

describe('M7 Audit Logs, Payment Receipts & Invoice Traceability integration (PostgreSQL)', () => {
  const app = createApp();
  const suffix = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  const sourceKp = Keypair.random();
  const destKp = Keypair.random();

  let adminToken = '';
  let requesterToken = '';
  let approverToken = '';
  let viewerToken = '';
  let wsBAdminToken = '';
  let adminUserId = '';
  let requesterUserId = '';
  let workspaceAId = '';
  let workspaceBId = '';
  let vendorId = '';

  afterAll(async () => {
    for (const wsId of createdWorkspaceIds) {
      await prisma.paymentReceipt.deleteMany({ where: { workspaceId: wsId } });
      await prisma.payment.deleteMany({ where: { workspaceId: wsId } });
      await prisma.auditEvent.deleteMany({ where: { workspaceId: wsId } });
      await prisma.approvalDecision.deleteMany({
        where: { approvalRequest: { workspaceId: wsId } },
      });
      await prisma.approvalRequest.deleteMany({ where: { workspaceId: wsId } });
      await prisma.policyEvaluation.deleteMany({ where: { workspaceId: wsId } });
      await prisma.invoice.deleteMany({ where: { workspaceId: wsId } });
      await prisma.vendor.deleteMany({ where: { workspaceId: wsId } });
      await prisma.workspacePolicy.deleteMany({ where: { workspaceId: wsId } });
      await prisma.workspaceMember.deleteMany({ where: { workspaceId: wsId } });
      await prisma.workspace.deleteMany({ where: { id: wsId } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  it('provisions isolated workspaces and RBAC roles', async () => {
    const register = async (label: string) => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: `M7 ${label}`,
          email: `m7-${label}-${suffix}@orbitops.local`,
          password: 'StrongPassword!123',
          workspaceName: `M7 ${label} WS`,
        })
        .expect(201);
      const body = (res.body as ApiSuccess<AuthResponseData>).data;
      createdUserIds.push(body.user.id);
      if (body.workspaces[0]) createdWorkspaceIds.push(body.workspaces[0].workspaceId);
      return body;
    };

    const admin = await register('admin');
    const reqUser = await register('requester');
    const appUser = await register('approver');
    const viewUser = await register('viewer');
    const wsB = await register('wsb');

    adminToken = admin.accessToken;
    adminUserId = admin.user.id;
    workspaceAId = admin.workspaces[0]?.workspaceId ?? '';

    requesterToken = reqUser.accessToken;
    requesterUserId = reqUser.user.id;
    approverToken = appUser.accessToken;
    viewerToken = viewUser.accessToken;
    wsBAdminToken = wsB.accessToken;
    workspaceBId = wsB.workspaces[0]?.workspaceId ?? '';

    for (const [label, role] of [
      ['requester', 'REQUESTER'],
      ['approver', 'APPROVER'],
      ['viewer', 'VIEWER'],
    ] as const) {
      await request(app)
        .post(`/api/workspaces/${workspaceAId}/members`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: `m7-${label}-${suffix}@orbitops.local`, role })
        .expect(201);
    }

    await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({
        maxSinglePaymentLimit: '500',
        requireApprovalAbove: '10',
        autoApproveLimit: '0',
        requireApprovedVendor: true,
        requireCompleteExtraction: false,
        allowSelfApproval: false,
        minApprovers: 1,
      })
      .expect(200);

    const vRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({
        name: 'Verified Stellar Supplier',
        email: 'supplier@orbitops.local',
        walletAddress: destKp.publicKey(),
      })
      .expect(201);
    vendorId = (vRes.body as ApiSuccess<{ id: string }>).data.id;

    await request(app)
      .patch(`/api/vendors/${vendorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({ isApproved: true })
      .expect(200);
  });

  it('tracks full invoice-to-payment-to-receipt traceability, enforces receipt honesty, concurrency, PDF output, and cross-workspace isolation', async () => {
    // 1. Create, evaluate, submit, and approve an invoice
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({
        vendorId,
        invoiceNumber: `INV-M7-${suffix}`,
        amount: '30.0000000',
        currency: 'USD',
        assetCode: 'USDC',
        description: 'M7 traceability hardware procurement',
      })
      .expect(201);
    const invoiceId = (invRes.body as ApiSuccess<{ id: string }>).data.id;

    await request(app)
      .post(`/api/invoices/${invoiceId}/evaluate`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);

    const submitApprovalRes = await request(app)
      .post(`/api/invoices/${invoiceId}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(201);
    const approvalId = (submitApprovalRes.body as ApiSuccess<{ id: string }>).data.id;

    await request(app)
      .post(`/api/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({ reason: 'Approved by M7 approver' })
      .expect(200);

    const mockTxHash = crypto.createHash('sha256').update(`m7-${suffix}`).digest('hex');
    const gateway = makeGatewayMock({
      sourceKp,
      destKp,
      txHash: mockTxHash,
      ledger: 777123,
      amountDecimal: '30.0000000',
    });

    // 2. Prepare payment (status = PREPARED; NOT submitted or confirmed yet)
    const prepared = await prepareInvoicePayment(
      workspaceAId,
      invoiceId,
      adminUserId,
      'ADMIN',
      { sourceWallet: sourceKp.publicKey(), idempotencyKey: `m7-pay-${suffix}` },
      gateway,
    );
    const paymentId = prepared.payment.id;

    // 3. Concurrent receipt requests while payment is PREPARED -> same persistent Receipt ID, unconfirmed status, null txHash
    const concurrentResponses = await Promise.all([
      request(app)
        .get(`/api/payments/${paymentId}/receipt`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceAId),
      request(app)
        .get(`/api/payments/${paymentId}/receipt`)
        .set('Authorization', `Bearer ${approverToken}`)
        .set('x-workspace-id', workspaceAId),
      request(app)
        .get(`/api/payments/${paymentId}/receipt`)
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', workspaceAId),
    ]);

    for (const r of concurrentResponses) {
      expect(r.status).toBe(200);
    }
    const rDtos = concurrentResponses.map(
      (r) =>
        (
          r.body as ApiSuccess<{
            receiptId: string;
            receiptNumber: string;
            verificationStatus: ReceiptVerificationStatus;
            isConfirmed: boolean;
            transactionHash: string | null;
            ledger: number | null;
            confirmedAt: string | null;
          }>
        ).data,
    );
    expect(new Set(rDtos.map((d) => d.receiptId)).size).toBe(1);
    expect(rDtos[0]?.verificationStatus).toBe(ReceiptVerificationStatus.PENDING);
    expect(rDtos[0]?.isConfirmed).toBe(false);
    expect(rDtos[0]?.transactionHash).toBeNull();
    expect(rDtos[0]?.ledger).toBeNull();
    expect(rDtos[0]?.confirmedAt).toBeNull();

    const dbReceiptCount = await prisma.paymentReceipt.count({ where: { paymentId } });
    expect(dbReceiptCount).toBe(1);

    // Pending PDF download works and stays valid PDF
    const pendingPdfRes = await request(app)
      .get(`/api/payments/${paymentId}/receipt/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    expect(pendingPdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pendingPdfRes.headers['x-content-type-options']).toBe('nosniff');
    expect((pendingPdfRes.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 4. Sign & Submit transaction -> receipt remains unconfirmed (SUBMITTED) until chain verify
    const tx = TransactionBuilder.fromXDR(
      prepared.payment.unsignedXdr ?? '',
      stellarConfig.networkPassphrase,
    );
    tx.sign(sourceKp);

    await submitPreparedPayment(
      workspaceAId,
      paymentId,
      adminUserId,
      'ADMIN',
      { signedXdr: tx.toXDR() },
      gateway,
    );

    const submittedReceiptRes = await request(app)
      .get(`/api/payments/${paymentId}/receipt`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    const submittedReceipt = (
      submittedReceiptRes.body as ApiSuccess<{
        verificationStatus: ReceiptVerificationStatus;
        isConfirmed: boolean;
        transactionHash: string;
        confirmedAt: string | null;
      }>
    ).data;
    expect(submittedReceipt.verificationStatus).toBe(ReceiptVerificationStatus.SUBMITTED);
    expect(submittedReceipt.isConfirmed).toBe(false);
    expect(submittedReceipt.transactionHash).toBe(mockTxHash);
    expect(submittedReceipt.confirmedAt).toBeNull();

    // 5. Verify on Stellar ledger -> receipt upgrades atomically to CONFIRMED with real hash, ledger & timestamp
    await verifyPaymentSettlement(workspaceAId, paymentId, adminUserId, gateway);

    const confirmedReceiptRes = await request(app)
      .get(`/api/payments/${paymentId}/receipt`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    const confirmedReceipt = (
      confirmedReceiptRes.body as ApiSuccess<{
        receiptId: string;
        receiptNumber: string;
        verificationStatus: ReceiptVerificationStatus;
        isConfirmed: boolean;
        transactionHash: string;
        ledger: number;
        confirmedAt: string;
        amount: string;
        asset: string;
        vendor: { name: string; walletAddress: string };
      }>
    ).data;
    expect(confirmedReceipt.receiptId).toBe(rDtos[0]?.receiptId);
    expect(confirmedReceipt.verificationStatus).toBe(ReceiptVerificationStatus.CONFIRMED);
    expect(confirmedReceipt.isConfirmed).toBe(true);
    expect(confirmedReceipt.transactionHash).toBe(mockTxHash);
    expect(confirmedReceipt.ledger).toBe(777123);
    expect(confirmedReceipt.confirmedAt).toBeTruthy();
    expect(confirmedReceipt.amount).toBe('30');
    expect(confirmedReceipt.asset).toBe('USDC');
    expect(confirmedReceipt.vendor.walletAddress).toBe(destKp.publicKey());

    const confirmedPdfRes = await request(app)
      .get(`/api/payments/${paymentId}/receipt/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    expect((confirmedPdfRes.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 6. Unauthorized / IDOR / invalid ID checks for receipts
    await request(app).get(`/api/payments/${paymentId}/receipt`).expect(401);
    await request(app).get(`/api/payments/${paymentId}/receipt/download`).expect(401);
    await request(app)
      .get(`/api/payments/${paymentId}/receipt`)
      .set('Authorization', `Bearer ${wsBAdminToken}`)
      .set('x-workspace-id', workspaceBId)
      .expect(404);
    await request(app)
      .get(`/api/payments/${paymentId}/receipt/download`)
      .set('Authorization', `Bearer ${wsBAdminToken}`)
      .set('x-workspace-id', workspaceBId)
      .expect(404);
    await request(app)
      .get(`/api/payments/${paymentId}/receipt`)
      .set('Authorization', `Bearer ${wsBAdminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(403);
    await request(app)
      .get('/api/payments/not-a-uuid/receipt')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(400);

    // 7. Full Invoice-to-Payment traceability check
    const historyRes = await request(app)
      .get(`/api/invoices/${invoiceId}/history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);

    const history = (
      historyRes.body as ApiSuccess<{
        invoice: { id: string; status: string };
        vendor: { id: string; isApproved: boolean };
        policyEvaluations: Array<{ id: string; decision: string }>;
        approvalRequests: Array<{
          id: string;
          status: string;
          decisions: Array<{ decision: string }>;
        }>;
        payments: Array<{
          id: string;
          status: PaymentStatus;
          transactionHash: string;
          receipt: { id: string; receiptNumber: string; verificationStatus: string } | null;
        }>;
        auditEvents: Array<{ action: string; entityType: string }>;
        traceabilityChain: {
          invoiceId: string;
          latestPolicyEvaluationId: string;
          latestApprovalRequestId: string;
          latestPaymentId: string;
          latestTransactionHash: string;
          latestReceiptId: string;
          isPaymentConfirmed: boolean;
        };
      }>
    ).data;

    expect(history.invoice.id).toBe(invoiceId);
    expect(history.invoice.status).toBe('CONFIRMED');
    expect(history.vendor.isApproved).toBe(true);
    expect(history.policyEvaluations.length).toBeGreaterThanOrEqual(1);
    expect(history.approvalRequests[0]?.decisions.length).toBe(1);
    expect(history.payments[0]?.id).toBe(paymentId);
    expect(history.payments[0]?.receipt?.id).toBe(confirmedReceipt.receiptId);
    expect(history.traceabilityChain.latestTransactionHash).toBe(mockTxHash);
    expect(history.traceabilityChain.latestReceiptId).toBe(confirmedReceipt.receiptId);
    expect(history.traceabilityChain.isPaymentConfirmed).toBe(true);

    const actionsInHistory = new Set(history.auditEvents.map((e) => e.action));
    expect(actionsInHistory.has('INVOICE_CREATED')).toBe(true);
    expect(actionsInHistory.has('POLICY_EVALUATED')).toBe(true);
    expect(actionsInHistory.has('APPROVAL_GRANTED')).toBe(true);
    expect(actionsInHistory.has('PAYMENT_CONFIRMED')).toBe(true);
    expect(actionsInHistory.has('PAYMENT_RECEIPT_GENERATED')).toBe(true);

    // Cross-workspace history IDOR blocked
    await request(app)
      .get(`/api/invoices/${invoiceId}/history`)
      .set('Authorization', `Bearer ${wsBAdminToken}`)
      .set('x-workspace-id', workspaceBId)
      .expect(404);
  });

  it('handles failed payments with missing txHash honestly and enforces audit RBAC, filtering, pagination, and immutability', async () => {
    // 1. Failed payment without transactionHash
    const inv2Res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({
        vendorId,
        invoiceNumber: `INV-FAIL-${suffix}`,
        amount: '15.0000000',
        currency: 'USD',
        assetCode: 'USDC',
      })
      .expect(201);
    const inv2Id = (inv2Res.body as ApiSuccess<{ id: string }>).data.id;

    const failedPayment = await prisma.payment.create({
      data: {
        workspaceId: workspaceAId,
        invoiceId: inv2Id,
        initiatedBy: adminUserId,
        idempotencyKey: `m7-failed-${suffix}`,
        network: 'testnet',
        asset: 'USDC',
        assetIssuer: stellarConfig.usdcIssuer,
        amount: '15.0000000',
        sourceWallet: sourceKp.publicKey(),
        destination: destKp.publicKey(),
        status: PaymentStatus.FAILED,
        transactionHash: null,
        failureReason: 'op_underfunded: Source account lacked Testnet USDC',
      },
    });

    const failedReceiptRes = await request(app)
      .get(`/api/payments/${failedPayment.id}/receipt`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    const failedReceipt = (
      failedReceiptRes.body as ApiSuccess<{
        verificationStatus: ReceiptVerificationStatus;
        isConfirmed: boolean;
        transactionHash: string | null;
        confirmedAt: string | null;
        failureReason: string;
      }>
    ).data;
    expect(failedReceipt.verificationStatus).toBe(ReceiptVerificationStatus.FAILED);
    expect(failedReceipt.isConfirmed).toBe(false);
    expect(failedReceipt.transactionHash).toBeNull();
    expect(failedReceipt.confirmedAt).toBeNull();
    expect(failedReceipt.failureReason).toMatch(/op_underfunded/);

    // 2. Audit Log RBAC: REQUESTER and VIEWER denied; ADMIN and APPROVER permitted
    await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(403);

    await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${viewerToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(403);

    await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${approverToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);

    // 3. Cross-workspace audit isolation
    const wsBAudit = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${wsBAdminToken}`)
      .set('x-workspace-id', workspaceBId)
      .expect(200);
    const wsBItems = (wsBAudit.body as ApiSuccess<{ items: Array<{ workspaceId: string }> }>).data
      .items;
    expect(wsBItems.every((e) => e.workspaceId === workspaceBId)).toBe(true);

    // 4. Filtering & stable non-overlapping pagination
    const page1 = await request(app)
      .get('/api/audit?page=1&limit=3&order=desc')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    const page2 = await request(app)
      .get('/api/audit?page=2&limit=3&order=desc')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);

    const p1 = (
      page1.body as ApiSuccess<{
        items: Array<{ id: string }>;
        pagination: { total: number; hasNextPage: boolean };
      }>
    ).data;
    const p2 = (
      page2.body as ApiSuccess<{
        items: Array<{ id: string }>;
        pagination: { hasPreviousPage: boolean };
      }>
    ).data;

    expect(p1.items.length).toBe(3);
    expect(p1.pagination.total).toBeGreaterThanOrEqual(6);
    expect(p1.pagination.hasNextPage).toBe(true);
    expect(p2.pagination.hasPreviousPage).toBe(true);
    const p1Ids = new Set(p1.items.map((i) => i.id));
    for (const item of p2.items) {
      expect(p1Ids.has(item.id)).toBe(false);
    }

    // Filter by action + entityType + actorId + date range
    const today = new Date().toISOString().slice(0, 10);
    const filteredRes = await request(app)
      .get(
        `/api/audit?action=INVOICE_CREATED&entityType=Invoice&actorId=${requesterUserId}&from=${today}&to=${today}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(200);
    const filteredItems = (
      filteredRes.body as ApiSuccess<{
        items: Array<{ action: string; entityType: string; actorId: string }>;
      }>
    ).data.items;
    expect(filteredItems.length).toBeGreaterThanOrEqual(2);
    expect(
      filteredItems.every(
        (e) =>
          e.action === 'INVOICE_CREATED' &&
          e.entityType === 'Invoice' &&
          e.actorId === requesterUserId,
      ),
    ).toBe(true);

    // Invalid pagination/date boundaries rejected
    await request(app)
      .get('/api/audit?limit=500')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(400);
    await request(app)
      .get('/api/audit?from=2026-12-20&to=2026-12-01')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(400);

    // 5. Append-only immutability: no mutation endpoints on /api/audit
    await request(app)
      .post('/api/audit')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .send({ action: 'FAKE_EVENT' })
      .expect(404);
    await request(app)
      .delete(`/api/audit/${p1.items[0]?.id ?? ''}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', workspaceAId)
      .expect(404);
  });
});
