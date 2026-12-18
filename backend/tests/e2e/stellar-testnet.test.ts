import crypto from 'node:crypto';
import { InvoiceStatus, PaymentStatus } from '@prisma/client';
import { Account, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { stellarConfig } from '../../src/config/stellar.config.js';
import { HorizonStellarGateway } from '../../src/modules/stellar/stellar.client.js';
import { buildUnsignedUsdcPaymentTx } from '../../src/modules/stellar/transaction-builder.js';
import { verifyConfirmedLedgerTransaction } from '../../src/modules/stellar/transaction-verifier.js';
import { parseAmountToBaseUnits } from '../../src/utils/money.js';

interface ApiSuccess<T> {
  success: true;
  data: T;
}

const rawFundedSecret = process.env['STELLAR_TESTNET_SOURCE_SECRET']?.trim() ?? '';
const hasFundedTestnetUsdcSecret = /^S[A-Z2-7]{55}$/.test(rawFundedSecret);

describe('Stellar Testnet LIVE E2E verification', () => {
  const gateway = new HorizonStellarGateway();
  const app = createApp();
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  afterAll(async () => {
    for (const wsId of createdWorkspaceIds) {
      await prisma.payment.deleteMany({ where: { workspaceId: wsId } }).catch(() => undefined);
      await prisma.auditEvent.deleteMany({ where: { workspaceId: wsId } }).catch(() => undefined);
      await prisma.approvalDecision
        .deleteMany({ where: { approvalRequest: { workspaceId: wsId } } })
        .catch(() => undefined);
      await prisma.approvalRequest
        .deleteMany({ where: { workspaceId: wsId } })
        .catch(() => undefined);
      await prisma.policyEvaluation
        .deleteMany({ where: { workspaceId: wsId } })
        .catch(() => undefined);
      await prisma.invoice.deleteMany({ where: { workspaceId: wsId } }).catch(() => undefined);
      await prisma.vendor.deleteMany({ where: { workspaceId: wsId } }).catch(() => undefined);
      await prisma.workspacePolicy
        .deleteMany({ where: { workspaceId: wsId } })
        .catch(() => undefined);
      await prisma.workspaceMember
        .deleteMany({ where: { workspaceId: wsId } })
        .catch(() => undefined);
      await prisma.workspace.deleteMany({ where: { id: wsId } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await prisma.user
        .deleteMany({ where: { id: { in: createdUserIds } } })
        .catch(() => undefined);
    }
  });

  it('verifies USDC asset on live Stellar Testnet, funds accounts via Friendbot, submits ChangeTrust, and validates real Horizon rejection of unfunded USDC payment', async () => {
    // 1. Verify official Circle Testnet USDC asset exists on live Testnet
    const assetCheck = await gateway.verifyConfiguredUsdcAsset();
    expect(assetCheck.verified).toBe(true);
    expect(assetCheck.assetCode).toBe('USDC');
    expect(assetCheck.issuer).toBe('GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

    // 2. Fund two real Testnet accounts via official Friendbot
    const sourceKp = Keypair.random();
    const destKp = Keypair.random();

    const [f1, f2] = await Promise.all([
      fetch(
        `https://horizon-testnet.stellar.org/friendbot?addr=${encodeURIComponent(sourceKp.publicKey())}`,
      ),
      fetch(
        `https://horizon-testnet.stellar.org/friendbot?addr=${encodeURIComponent(destKp.publicKey())}`,
      ),
    ]);
    expect(f1.ok).toBe(true);
    expect(f2.ok).toBe(true);

    // 3. Load live accounts & fee from Stellar Testnet and establish USDC trustline on destination
    const [srcSnap, dstSnap, baseFee] = await Promise.all([
      gateway.loadAccountSnapshot(sourceKp.publicKey()),
      gateway.loadAccountSnapshot(destKp.publicKey()),
      gateway.fetchSuggestedFeeBaseUnits(),
    ]);
    expect(srcSnap.exists).toBe(true);
    expect(dstSnap.exists).toBe(true);
    expect(srcSnap.usdcTrustline.exists).toBe(false);

    const destTrustTx = new TransactionBuilder(
      new Account(destKp.publicKey(), dstSnap.sequenceNumber),
      {
        fee: baseFee.toString(),
        networkPassphrase: stellarConfig.networkPassphrase,
        timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 120 },
      },
    )
      .addOperation(Operation.changeTrust({ asset: stellarConfig.usdcAsset }))
      .build();
    destTrustTx.sign(destKp);

    const trustOutcome = await gateway.submitSignedTransaction(destTrustTx.toXDR());
    expect(trustOutcome.outcome).toBe('SUBMITTED');
    if (trustOutcome.outcome === 'SUBMITTED') {
      expect(trustOutcome.successful).toBe(true);
      const ledgerTx = await gateway.verifyTransactionOnLedger(trustOutcome.hash);
      expect(ledgerTx.found).toBe(true);
      expect(ledgerTx.successful).toBe(true);
    }

    const dstAfterTrust = await gateway.loadAccountSnapshot(destKp.publicKey());
    expect(dstAfterTrust.usdcTrustline.exists).toBe(true);
    expect(dstAfterTrust.usdcTrustline.isAuthorized).toBe(true);

    // 4. Build unsigned USDC payment XDR and verify real Horizon rejection when source lacks USDC balance
    const unsigned = buildUnsignedUsdcPaymentTx({
      sourcePublicKey: sourceKp.publicKey(),
      sourceSequence: srcSnap.sequenceNumber,
      destinationPublicKey: destKp.publicKey(),
      amountBaseUnits: parseAmountToBaseUnits('10'),
      feeBaseUnits: baseFee,
    });

    const signed = TransactionBuilder.fromXDR(
      unsigned.unsignedXdr,
      stellarConfig.networkPassphrase,
    );
    signed.sign(sourceKp);

    const submitRes = await gateway.submitSignedTransaction(signed.toXDR());
    expect(submitRes.outcome).toBe('REJECTED');
  }, 60_000);

  it.skipIf(!hasFundedTestnetUsdcSecret)(
    'executes a full non-custodial USDC transfer via OrbitOps backend, submits to Stellar Testnet, verifies Horizon ledger settlement, and transitions PostgreSQL Payment to CONFIRMED only after verification',
    async () => {
      const fundedKp = Keypair.fromSecret(rawFundedSecret);
      const sourceSnap = await gateway.loadAccountSnapshot(fundedKp.publicKey());
      expect(sourceSnap.exists).toBe(true);
      expect(sourceSnap.usdcTrustline.exists).toBe(true);
      expect(sourceSnap.usdcTrustline.isAuthorized).toBe(true);
      const transferAmount = '1.0000000';
      expect(sourceSnap.usdcTrustline.availableToSendBaseUnits).toBeGreaterThanOrEqual(
        parseAmountToBaseUnits(transferAmount),
      );

      // Prepare an ephemeral Testnet vendor destination account with Friendbot XLM + USDC trustline
      const destKp = Keypair.random();
      const friendbotRes = await fetch(
        `https://horizon-testnet.stellar.org/friendbot?addr=${encodeURIComponent(destKp.publicKey())}`,
      );
      expect(friendbotRes.ok).toBe(true);

      const [dstSnap, baseFee] = await Promise.all([
        gateway.loadAccountSnapshot(destKp.publicKey()),
        gateway.fetchSuggestedFeeBaseUnits(),
      ]);
      expect(dstSnap.exists).toBe(true);

      const trustTx = new TransactionBuilder(
        new Account(destKp.publicKey(), dstSnap.sequenceNumber),
        {
          fee: baseFee.toString(),
          networkPassphrase: stellarConfig.networkPassphrase,
          timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 120 },
        },
      )
        .addOperation(Operation.changeTrust({ asset: stellarConfig.usdcAsset }))
        .build();
      trustTx.sign(destKp);

      const trustSubmit = await gateway.submitSignedTransaction(trustTx.toXDR());
      expect(trustSubmit.outcome).toBe('SUBMITTED');

      // Provision workspace, requester, admin approver, policy, approved vendor, and approved invoice in PostgreSQL
      const suffix = crypto.randomUUID().slice(0, 8);
      const adminReg = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Testnet Admin',
          email: `testnet-admin-${suffix}@orbitops.local`,
          password: 'TestnetStrongPassword!123',
          workspaceName: `Testnet WS ${suffix}`,
        })
        .expect(201);

      const adminBody = adminReg.body as ApiSuccess<{
        user: { id: string };
        workspaces: Array<{ workspaceId: string }>;
        accessToken: string;
      }>;
      const adminToken = adminBody.data.accessToken;
      const workspaceId = adminBody.data.workspaces[0]?.workspaceId ?? '';
      createdUserIds.push(adminBody.data.user.id);
      createdWorkspaceIds.push(workspaceId);

      const requesterReg = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Testnet Requester',
          email: `testnet-req-${suffix}@orbitops.local`,
          password: 'TestnetStrongPassword!123',
          workspaceName: `Req WS ${suffix}`,
        })
        .expect(201);
      const reqBody = requesterReg.body as ApiSuccess<{
        user: { id: string };
        workspaces: Array<{ workspaceId: string }>;
        accessToken: string;
      }>;
      const requesterToken = reqBody.data.accessToken;
      createdUserIds.push(reqBody.data.user.id);
      if (reqBody.data.workspaces[0]?.workspaceId) {
        createdWorkspaceIds.push(reqBody.data.workspaces[0].workspaceId);
      }

      await request(app)
        .post(`/api/workspaces/${workspaceId}/members`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `testnet-req-${suffix}@orbitops.local`,
          role: 'REQUESTER',
        })
        .expect(201);

      await request(app)
        .put('/api/policies')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .send({
          maxSinglePaymentLimit: '100',
          requireApprovalAbove: '0',
          autoApproveLimit: '0',
          requireApprovedVendor: true,
          requireCompleteExtraction: false,
          allowSelfApproval: false,
          minApprovers: 1,
        })
        .expect(200);

      const vendorRes = await request(app)
        .post('/api/vendors')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .send({
          name: `Testnet Vendor ${suffix}`,
          walletAddress: destKp.publicKey(),
        })
        .expect(201);
      const vendorId = (vendorRes.body as ApiSuccess<{ id: string }>).data.id;

      await request(app)
        .patch(`/api/vendors/${vendorId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .send({ isApproved: true })
        .expect(200);

      const invoiceRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', workspaceId)
        .send({
          vendorId,
          invoiceNumber: `E2E-USDC-${suffix}`,
          amount: transferAmount,
          currency: 'USD',
          assetCode: 'USDC',
          description: 'Live Stellar Testnet USDC verification invoice',
        })
        .expect(201);
      const invoiceId = (invoiceRes.body as ApiSuccess<{ id: string }>).data.id;

      await request(app)
        .post(`/api/invoices/${invoiceId}/evaluate`)
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', workspaceId)
        .expect(200);

      const submitApprovalRes = await request(app)
        .post(`/api/invoices/${invoiceId}/submit`)
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', workspaceId)
        .expect(201);
      const approvalId = (submitApprovalRes.body as ApiSuccess<{ id: string }>).data.id;

      await request(app)
        .post(`/api/approvals/${approvalId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .send({ reason: 'Approved for live Testnet settlement test' })
        .expect(200);

      // Prepare payment via OrbitOps API against live Stellar Testnet
      const prepareRes = await request(app)
        .post(`/api/payments/${invoiceId}/prepare`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .set('Idempotency-Key', `testnet-e2e-${suffix}`)
        .send({ sourceWallet: fundedKp.publicKey() })
        .expect(201);

      const preparedData = (
        prepareRes.body as ApiSuccess<{
          payment: {
            id: string;
            status: PaymentStatus;
            unsignedXdr: string;
            preparedTxHash: string;
            destination: string;
            amount: string;
          };
        }>
      ).data;
      expect(preparedData.payment.status).toBe(PaymentStatus.PREPARED);
      expect(preparedData.payment.destination).toBe(destKp.publicKey());

      // Client wallet signs the backend-prepared XDR without backend custody of the secret key
      const txToSign = TransactionBuilder.fromXDR(
        preparedData.payment.unsignedXdr,
        stellarConfig.networkPassphrase,
      );
      txToSign.sign(fundedKp);

      const submitApiRes = await request(app)
        .post(`/api/payments/${preparedData.payment.id}/submit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .send({ signedXdr: txToSign.toXDR() })
        .expect(200);

      const submittedPayment = (
        submitApiRes.body as ApiSuccess<{
          id: string;
          status: PaymentStatus;
          transactionHash: string;
          ledger: number | null;
        }>
      ).data;

      // Verify DB record transitioned to SUBMITTED (never CONFIRMED purely on submission)
      expect(submittedPayment.status).toBe(PaymentStatus.SUBMITTED);
      expect(submittedPayment.transactionHash).toMatch(/^[a-f0-9]{64}$/i);

      const preVerifyRow = await prisma.payment.findUniqueOrThrow({
        where: { id: submittedPayment.id },
      });
      expect(preVerifyRow.status).toBe(PaymentStatus.SUBMITTED);

      // Query /api/payments/:id/verify until Horizon ledger confirmation succeeds
      const verifyApiRes = await request(app)
        .get(`/api/payments/${submittedPayment.id}/verify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', workspaceId)
        .expect(200);

      const verifyBody = (
        verifyApiRes.body as ApiSuccess<{
          payment: {
            id: string;
            status: PaymentStatus;
            transactionHash: string;
            ledger: number | null;
            sourceWallet: string;
            destination: string;
            asset: string;
            assetIssuer: string;
            amount: string;
          };
          verification: {
            verified: boolean;
            networkFound: boolean;
            ledger: number | null;
          };
        }>
      ).data;

      expect(verifyBody.verification.verified).toBe(true);
      expect(verifyBody.verification.networkFound).toBe(true);
      expect(verifyBody.payment.status).toBe(PaymentStatus.CONFIRMED);
      expect(verifyBody.payment.sourceWallet).toBe(fundedKp.publicKey());
      expect(verifyBody.payment.destination).toBe(destKp.publicKey());
      expect(verifyBody.payment.asset).toBe('USDC');
      expect(verifyBody.payment.assetIssuer).toBe(stellarConfig.usdcIssuer);
      expect(verifyBody.payment.amount).toBe('1');

      // Confirm PostgreSQL Payment and Invoice rows independently reached CONFIRMED after chain verification
      const [dbPayment, dbInvoice] = await Promise.all([
        prisma.payment.findUniqueOrThrow({ where: { id: submittedPayment.id } }),
        prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
      ]);
      expect(dbPayment.status).toBe(PaymentStatus.CONFIRMED);
      expect(dbPayment.transactionHash).toBe(submittedPayment.transactionHash);
      expect(dbInvoice.status).toBe(InvoiceStatus.CONFIRMED);

      // Independent Horizon check confirming actual ledger transaction details
      const ledgerTx = await gateway.verifyTransactionOnLedger(submittedPayment.transactionHash);
      expect(ledgerTx.found).toBe(true);
      expect(ledgerTx.successful).toBe(true);
      const intentCheck = verifyConfirmedLedgerTransaction({
        ledgerTx,
        expected: {
          sourceWallet: fundedKp.publicKey(),
          destination: destKp.publicKey(),
          asset: 'USDC',
          assetIssuer: stellarConfig.usdcIssuer,
          amountBaseUnits: parseAmountToBaseUnits(transferAmount),
        },
      });
      expect(intentCheck.verified).toBe(true);

      console.info(
        `[LIVE TESTNET USDC SETTLEMENT VERIFIED] txHash=${submittedPayment.transactionHash} ledger=${String(ledgerTx.ledger)} source=${fundedKp.publicKey()} dest=${destKp.publicKey()} amount=${transferAmount} USDC issuer=${stellarConfig.usdcIssuer}`,
      );
    },
    120_000,
  );
});
