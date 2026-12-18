import crypto from 'node:crypto';
import { PaymentStatus } from '@prisma/client';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { stellarConfig } from '../../src/config/stellar.config.js';
import { PaymentConfirmationWorker } from '../../src/jobs/payment-confirmation.job.js';
import {
  prepareInvoicePayment,
  submitPreparedPayment,
  verifyPaymentSettlement,
} from '../../src/modules/payments/payments.service.js';
import type {
  StellarAccountSnapshot,
  StellarGateway,
  StellarLedgerTransactionResult,
  StellarSubmitOutcome,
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

function makeFakeGateway(options: {
  sourceKp: Keypair;
  destKp: Keypair;
  usdcBalance?: string;
  submitOutcome?: StellarSubmitOutcome;
  ledgerResult?: StellarLedgerTransactionResult;
}): StellarGateway {
  return {
    verifyConfiguredUsdcAsset: () =>
      Promise.resolve({
        verified: true,
        assetCode: stellarConfig.usdcAssetCode,
        issuer: stellarConfig.usdcIssuer,
      }),
    loadAccountSnapshot: (publicKey: string): Promise<StellarAccountSnapshot> => {
      if (publicKey === options.sourceKp.publicKey()) {
        return Promise.resolve({
          publicKey,
          exists: true,
          sequenceNumber: '500',
          xlmBalanceBaseUnits: parseAmountToBaseUnits('100'),
          xlmAvailableForFeeBaseUnits: parseAmountToBaseUnits('90'),
          usdcTrustline: {
            exists: true,
            isAuthorized: true,
            balanceBaseUnits: parseAmountToBaseUnits(options.usdcBalance ?? '5000'),
            availableToSendBaseUnits: parseAmountToBaseUnits(options.usdcBalance ?? '5000'),
            availableToReceiveBaseUnits: parseAmountToBaseUnits('100000'),
          },
          signers: [{ key: options.sourceKp.publicKey(), weight: 1, type: 'ed25519_public_key' }],
          thresholds: { low: 0, med: 0, high: 0 },
        });
      }
      return Promise.resolve({
        publicKey,
        exists: true,
        sequenceNumber: '200',
        xlmBalanceBaseUnits: parseAmountToBaseUnits('50'),
        xlmAvailableForFeeBaseUnits: parseAmountToBaseUnits('40'),
        usdcTrustline: {
          exists: true,
          isAuthorized: true,
          balanceBaseUnits: parseAmountToBaseUnits('10'),
          availableToSendBaseUnits: parseAmountToBaseUnits('10'),
          availableToReceiveBaseUnits: parseAmountToBaseUnits('100000'),
        },
        signers: [{ key: options.destKp.publicKey(), weight: 1, type: 'ed25519_public_key' }],
        thresholds: { low: 0, med: 0, high: 0 },
      });
    },
    fetchSuggestedFeeBaseUnits: () => Promise.resolve(100),
    submitSignedTransaction: () =>
      Promise.resolve(
        options.submitOutcome ?? {
          outcome: 'SUBMITTED',
          hash: 'mock-tx-hash-never-used-as-prod',
          ledger: 12345,
          successful: true,
        },
      ),
    verifyTransactionOnLedger: (txHash: string) =>
      Promise.resolve(
        options.ledgerResult ?? {
          found: true,
          successful: true,
          hash: txHash,
          ledger: 12345,
          createdAt: new Date().toISOString(),
          feeCharged: '100',
          sourceAccount: options.sourceKp.publicKey(),
          operations: [
            {
              type: 'payment',
              from: options.sourceKp.publicKey(),
              to: options.destKp.publicKey(),
              assetCode: stellarConfig.usdcAssetCode,
              assetIssuer: stellarConfig.usdcIssuer,
              amountBaseUnits: parseAmountToBaseUnits('250'),
            },
          ],
        },
      ),
  };
}

describe('Payments lifecycle, security, concurrency & reconciliation (PostgreSQL)', () => {
  const app = createApp();
  const runId = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const password = 'StrongPassword!2026';

  const sourceKp = Keypair.random();
  const vendorKp = Keypair.random();

  let adminId = '';
  let approverId = '';
  let requesterId = '';
  let adminToken = '';
  let approverToken = '';
  let requesterToken = '';
  let outsiderToken = '';
  let ws1Id = '';
  let ws2Id = '';
  let vendorId = '';

  afterAll(async () => {
    if (createdWorkspaceIds.length > 0) {
      await prisma.payment.deleteMany({ where: { workspaceId: { in: createdWorkspaceIds } } });
      await prisma.approvalDecision.deleteMany({
        where: { workspaceId: { in: createdWorkspaceIds } },
      });
      await prisma.approvalRequest.deleteMany({
        where: { workspaceId: { in: createdWorkspaceIds } },
      });
      await prisma.policyEvaluation.deleteMany({
        where: { workspaceId: { in: createdWorkspaceIds } },
      });
      await prisma.auditEvent.deleteMany({
        where: { workspaceId: { in: createdWorkspaceIds } },
      });
      await prisma.invoice.deleteMany({ where: { workspaceId: { in: createdWorkspaceIds } } });
      await prisma.vendor.deleteMany({ where: { workspaceId: { in: createdWorkspaceIds } } });
      await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  async function setupApprovedInvoice(invNum: string, amount = '250.00'): Promise<string> {
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId,
        invoiceNumber: invNum,
        amount,
        currency: 'USD',
        assetCode: 'USDC',
      });
    expect(invRes.status).toBe(201);
    const invId = (invRes.body as ApiSuccess<{ id: string }>).data.id;

    await request(app)
      .post(`/api/invoices/${invId}/evaluate`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);

    const subRes = await request(app)
      .post(`/api/invoices/${invId}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(subRes.status).toBe(201);
    const appId = (subRes.body as ApiSuccess<{ id: string }>).data.id;

    const appRes = await request(app)
      .post(`/api/approvals/${appId}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'Approved for M6 test' });
    expect(appRes.status).toBe(200);
    return invId;
  }

  it('sets up workspace, policy, approved vendor, and stellar config endpoint', async () => {
    const register = async (name: string, email: string): Promise<AuthResponseData> => {
      const r = await request(app).post('/api/auth/register').send({ name, email, password });
      expect(r.status).toBe(201);
      const data = (r.body as ApiSuccess<AuthResponseData>).data;
      createdUserIds.push(data.user.id);
      if (data.workspaces[0]?.workspaceId) {
        createdWorkspaceIds.push(data.workspaces[0].workspaceId);
      }
      return data;
    };

    const admin = await register('M6 Admin', `m6-admin-${runId}@orbitops.test`);
    adminId = admin.user.id;
    adminToken = admin.accessToken;
    ws1Id = admin.workspaces[0]?.workspaceId ?? '';

    const approver = await register('M6 Approver', `m6-app-${runId}@orbitops.test`);
    approverId = approver.user.id;
    approverToken = approver.accessToken;

    const requester = await register('M6 Requester', `m6-req-${runId}@orbitops.test`);
    requesterId = requester.user.id;
    requesterToken = requester.accessToken;

    const outsider = await register('M6 Outsider', `m6-out-${runId}@orbitops.test`);
    outsiderToken = outsider.accessToken;
    ws2Id = outsider.workspaces[0]?.workspaceId ?? '';

    await request(app)
      .post(`/api/workspaces/${ws1Id}/members`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: `m6-app-${runId}@orbitops.test`, role: 'APPROVER' });

    await request(app)
      .post(`/api/workspaces/${ws1Id}/members`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: `m6-req-${runId}@orbitops.test`, role: 'REQUESTER' });

    await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        maxSinglePaymentLimit: '5000',
        requireApprovalAbove: '100',
        autoApproveLimit: '0',
        minApprovers: 1,
      });

    const vRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ name: 'M6 Stellar Vendor', walletAddress: vendorKp.publicKey() });
    vendorId = (vRes.body as ApiSuccess<{ id: string }>).data.id;

    await request(app)
      .patch(`/api/vendors/${vendorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ isApproved: true });

    const cfgRes = await request(app)
      .get('/api/stellar/config')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cfgRes.status).toBe(200);
    expect((cfgRes.body as ApiSuccess<{ network: string }>).data.network).toBe('testnet');
  });

  it('blocks unapproved invoices, disallowed roles, and cross-workspace payment preparation', async () => {
    const draftRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ vendorId, invoiceNumber: `M6-UNAPP-${runId}`, amount: '100.00' });
    const draftId = (draftRes.body as ApiSuccess<{ id: string }>).data.id;

    const gw = makeFakeGateway({ sourceKp, destKp: vendorKp });

    // Unapproved invoice cannot be prepared
    await expect(
      prepareInvoicePayment(
        ws1Id,
        draftId,
        adminId,
        'ADMIN',
        { sourceWallet: sourceKp.publicKey() },
        gw,
      ),
    ).rejects.toMatchObject({ code: 'INVOICE_NOT_APPROVED', statusCode: 409 });

    // REQUESTER cannot prepare payment
    await expect(
      prepareInvoicePayment(
        ws1Id,
        draftId,
        requesterId,
        'REQUESTER',
        { sourceWallet: sourceKp.publicKey() },
        gw,
      ),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_ROLE', statusCode: 403 });

    // Cross-workspace HTTP prepare rejected
    const crossHttp = await request(app)
      .post(`/api/payments/${draftId}/prepare`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .set('x-workspace-id', ws2Id)
      .send({ sourceWallet: sourceKp.publicKey() });
    expect(crossHttp.status).toBe(404);
  });

  it('enforces idempotency, concurrent prepare lock, anti-tamper submit, confirmation, and worker reconciliation', async () => {
    const invId = await setupApprovedInvoice(`M6-PAY-${runId}`, '250.00');
    const gw = makeFakeGateway({ sourceKp, destKp: vendorKp });

    // Concurrent prepare race with DIFFERENT idempotency keys -> only 1 succeeds
    const [p1, p2] = await Promise.allSettled([
      prepareInvoicePayment(
        ws1Id,
        invId,
        adminId,
        'ADMIN',
        { sourceWallet: sourceKp.publicKey(), idempotencyKey: `k1-${runId}` },
        gw,
      ),
      prepareInvoicePayment(
        ws1Id,
        invId,
        approverId,
        'APPROVER',
        { sourceWallet: sourceKp.publicKey(), idempotencyKey: `k2-${runId}` },
        gw,
      ),
    ]);

    const fulfilled = [p1, p2].filter((r) => r.status === 'fulfilled');
    const rejected = [p1, p2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const prepared = (
      fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof prepareInvoicePayment>>>
    ).value;
    expect(prepared.payment.status).toBe(PaymentStatus.PREPARED);
    const paymentId = prepared.payment.id;
    const usedIdemKey = prepared.payment.idempotencyKey;

    // Idempotent replay with same key returns same payment
    const replay = await prepareInvoicePayment(
      ws1Id,
      invId,
      adminId,
      'ADMIN',
      { sourceWallet: sourceKp.publicKey(), idempotencyKey: usedIdemKey },
      gw,
    );
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.payment.id).toBe(paymentId);

    // Tampered signed XDR (wrong signer) rejected and audited
    const badTx = TransactionBuilder.fromXDR(
      prepared.payment.unsignedXdr ?? '',
      stellarConfig.networkPassphrase,
    );
    badTx.sign(Keypair.random());
    await expect(
      submitPreparedPayment(ws1Id, paymentId, adminId, 'ADMIN', { signedXdr: badTx.toXDR() }, gw),
    ).rejects.toMatchObject({ code: 'INVALID_SIGNATURE', statusCode: 400 });

    // Properly signed XDR submits -> SUBMITTED (NOT CONFIRMED yet!)
    const validTx = TransactionBuilder.fromXDR(
      prepared.payment.unsignedXdr ?? '',
      stellarConfig.networkPassphrase,
    );
    validTx.sign(sourceKp);
    const submitted = await submitPreparedPayment(
      ws1Id,
      paymentId,
      adminId,
      'ADMIN',
      { signedXdr: validTx.toXDR() },
      gw,
    );
    expect(submitted.status).toBe(PaymentStatus.SUBMITTED);
    expect(submitted.transactionHash).toBeTruthy();

    // Duplicate submission rejected
    await expect(
      submitPreparedPayment(ws1Id, paymentId, adminId, 'ADMIN', { signedXdr: validTx.toXDR() }, gw),
    ).rejects.toMatchObject({ code: 'DUPLICATE_PAYMENT_SUBMISSION', statusCode: 409 });

    // Confirmation worker reconciles SUBMITTED -> CONFIRMED
    const worker = new PaymentConfirmationWorker(gw);
    const tick = await worker.runOnce();
    expect(tick.confirmed).toBeGreaterThanOrEqual(1);

    const verified = await verifyPaymentSettlement(ws1Id, paymentId, adminId, gw);
    expect(verified.verification.verified).toBe(true);
    expect(verified.payment.status).toBe(PaymentStatus.CONFIRMED);

    const invAfter = await prisma.invoice.findUnique({ where: { id: invId } });
    expect(invAfter?.status).toBe('CONFIRMED');
  });

  it('flags ambiguous submission timeout as RECONCILIATION_REQUIRED when ledger tx is not yet visible', async () => {
    const invId = await setupApprovedInvoice(`M6-AMB-${runId}`, '250.00');
    const timeoutGw = makeFakeGateway({
      sourceKp,
      destKp: vendorKp,
      submitOutcome: {
        outcome: 'AMBIGUOUS_TIMEOUT',
        message: 'Horizon timeout',
      },
      ledgerResult: {
        found: false,
        successful: false,
        hash: 'unknown',
        ledger: null,
        createdAt: null,
        feeCharged: null,
        sourceAccount: null,
        operations: [],
      },
    });

    const prepared = await prepareInvoicePayment(
      ws1Id,
      invId,
      adminId,
      'ADMIN',
      { sourceWallet: sourceKp.publicKey() },
      timeoutGw,
    );

    const tx = TransactionBuilder.fromXDR(
      prepared.payment.unsignedXdr ?? '',
      stellarConfig.networkPassphrase,
    );
    tx.sign(sourceKp);

    const result = await submitPreparedPayment(
      ws1Id,
      prepared.payment.id,
      adminId,
      'ADMIN',
      { signedXdr: tx.toXDR() },
      timeoutGw,
    );
    expect(result.status).toBe(PaymentStatus.RECONCILIATION_REQUIRED);
  });
});
