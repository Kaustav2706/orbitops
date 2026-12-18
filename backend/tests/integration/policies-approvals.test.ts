import crypto from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';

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

interface PolicyData {
  id: string;
  version: number;
  maxSinglePaymentLimit: string;
  minApprovers: number;
}

interface EvaluationData {
  id: string;
  decision: string;
  reasonCodes: string[];
  invoiceStatusAfter: string;
  isStale?: boolean;
}

interface ApprovalData {
  id: string;
  status: string;
  requiredApprovals: number;
  invoice: { id: string; status: string };
  decisions: Array<{ approverId: string; decision: string }>;
}

describe('Policy Engine & Human Approval Workflow integration (PostgreSQL)', () => {
  const app = createApp();
  const runId = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const password = 'StrongPassword!2026';

  const adminEmail = `m5-admin-${runId}@orbitops.test`;
  const requesterEmail = `m5-req-${runId}@orbitops.test`;
  const approver1Email = `m5-app1-${runId}@orbitops.test`;
  const approver2Email = `m5-app2-${runId}@orbitops.test`;
  const viewerEmail = `m5-view-${runId}@orbitops.test`;
  const outsiderEmail = `m5-out-${runId}@orbitops.test`;

  const vendorWallet = Keypair.random().publicKey();

  let adminToken = '';
  let requesterToken = '';
  let approver1Token = '';
  let approver2Token = '';
  let viewerToken = '';
  let outsiderToken = '';

  let ws1Id = '';
  let ws2Id = '';
  let vendorId = '';
  let invoice1Id = '';
  let approval1Id = '';

  afterAll(async () => {
    if (createdWorkspaceIds.length > 0) {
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

  async function registerUser(name: string, email: string): Promise<AuthResponseData> {
    const res = await request(app).post('/api/auth/register').send({ name, email, password });
    expect(res.status).toBe(201);
    const data = (res.body as ApiSuccess<AuthResponseData>).data;
    createdUserIds.push(data.user.id);
    if (data.workspaces[0]?.workspaceId) {
      createdWorkspaceIds.push(data.workspaces[0].workspaceId);
    }
    return data;
  }

  it('sets up workspace roles and an approved vendor', async () => {
    const admin = await registerUser('M5 Admin', adminEmail);
    adminToken = admin.accessToken;
    ws1Id = admin.workspaces[0]?.workspaceId ?? '';

    const requester = await registerUser('M5 Requester', requesterEmail);
    requesterToken = requester.accessToken;

    const app1 = await registerUser('M5 Approver 1', approver1Email);
    approver1Token = app1.accessToken;

    const app2 = await registerUser('M5 Approver 2', approver2Email);
    approver2Token = app2.accessToken;

    const viewer = await registerUser('M5 Viewer', viewerEmail);
    viewerToken = viewer.accessToken;

    const outsider = await registerUser('M5 Outsider', outsiderEmail);
    outsiderToken = outsider.accessToken;
    ws2Id = outsider.workspaces[0]?.workspaceId ?? '';

    for (const [email, role] of [
      [requesterEmail, 'REQUESTER'],
      [approver1Email, 'APPROVER'],
      [approver2Email, 'APPROVER'],
      [viewerEmail, 'VIEWER'],
    ] as const) {
      const addRes = await request(app)
        .post(`/api/workspaces/${ws1Id}/members`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email, role });
      expect(addRes.status).toBe(201);
    }

    const vRes = await request(app)
      .post('/api/vendors')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ name: 'Approved Stellar Vendor', walletAddress: vendorWallet });
    expect(vRes.status).toBe(201);
    vendorId = (vRes.body as ApiSuccess<{ id: string }>).data.id;

    // Leave unapproved initially to test BLOCKED -> APPROVED vendor flow
  });

  it('enforces ADMIN-only policy configuration and blocks invalid policies', async () => {
    // Non-ADMIN cannot update policy
    const appUpdate = await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({ maxSinglePaymentLimit: '1000', requireApprovalAbove: '100' });
    expect(appUpdate.status).toBe(403);

    // Contradictory policy rejected
    const badPolicy = await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        maxSinglePaymentLimit: '500',
        requireApprovalAbove: '1000',
        autoApproveLimit: '100',
      });
    expect(badPolicy.status).toBe(400);

    // Admin sets valid restrictive policy
    const okPolicy = await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        maxSinglePaymentLimit: '5000',
        requireApprovalAbove: '100',
        autoApproveLimit: '0',
        allowSelfApproval: false,
        requireApprovedVendor: true,
        requireCompleteExtraction: true,
        minApprovers: 1,
      });
    expect(okPolicy.status).toBe(200);
    expect((okPolicy.body as ApiSuccess<PolicyData>).data.maxSinglePaymentLimit).toBe('5000');
  });

  it('evaluates policy deterministically, blocks unapproved vendor, then routes eligible invoice to approval', async () => {
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        vendorId,
        invoiceNumber: `M5-INV-1-${runId}`,
        amount: '350.00',
        currency: 'USD',
        assetCode: 'USDC',
      });
    expect(invRes.status).toBe(201);
    invoice1Id = (invRes.body as ApiSuccess<{ id: string }>).data.id;

    // Evaluation fails while vendor is unapproved
    const blockedEval = await request(app)
      .post(`/api/invoices/${invoice1Id}/evaluate`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(blockedEval.status).toBe(200);
    const blockedData = (blockedEval.body as ApiSuccess<EvaluationData>).data;
    expect(blockedData.decision).toBe('BLOCKED');
    expect(blockedData.reasonCodes).toContain('VENDOR_NOT_APPROVED');
    expect(blockedData.invoiceStatusAfter).toBe('BLOCKED');

    // Submitting blocked invoice fails cleanly with 422
    const submitBlocked = await request(app)
      .post(`/api/invoices/${invoice1Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(submitBlocked.status).toBe(422);

    // Admin approves vendor, re-evaluate -> NEEDS_APPROVAL (READY_FOR_APPROVAL)
    await request(app)
      .patch(`/api/vendors/${vendorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ isApproved: true });

    const readyEval = await request(app)
      .post(`/api/invoices/${invoice1Id}/evaluate`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(readyEval.status).toBe(200);
    const readyData = (readyEval.body as ApiSuccess<EvaluationData>).data;
    expect(readyData.decision).toBe('NEEDS_APPROVAL');
    expect(readyData.invoiceStatusAfter).toBe('READY_FOR_APPROVAL');

    // Submit for approval -> PENDING_APPROVAL
    const submitOk = await request(app)
      .post(`/api/invoices/${invoice1Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(submitOk.status).toBe(201);
    const appData = (submitOk.body as ApiSuccess<ApprovalData>).data;
    expect(appData.status).toBe('PENDING');
    expect(appData.invoice.status).toBe('PENDING_APPROVAL');
    approval1Id = appData.id;

    // Duplicate submit rejected
    const dupSubmit = await request(app)
      .post(`/api/invoices/${invoice1Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(dupSubmit.status).toBe(409);
    expect((dupSubmit.body as ApiFailure).error.code).toBe('APPROVAL_ALREADY_PENDING');

    // Direct status override via PATCH is rejected
    const massAssign = await request(app)
      .patch(`/api/invoices/${invoice1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ status: 'APPROVED' });
    expect(massAssign.status).toBe(400);
  });

  it('blocks self-approval, viewer approval, cross-workspace access, and approves via eligible approver', async () => {
    // Requester self-approval blocked
    const selfApprove = await request(app)
      .post(`/api/approvals/${approval1Id}/approve`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'Self approving' });
    expect(selfApprove.status).toBe(403);

    // Viewer approval blocked
    const viewerApprove = await request(app)
      .post(`/api/approvals/${approval1Id}/approve`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(viewerApprove.status).toBe(403);
    expect((viewerApprove.body as ApiFailure).error.code).toBe('INSUFFICIENT_ROLE');

    // Cross-workspace outsider blocked
    const crossApprove = await request(app)
      .post(`/api/approvals/${approval1Id}/approve`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .set('x-workspace-id', ws2Id)
      .send({});
    expect(crossApprove.status).toBe(404);

    // Eligible APPROVER approves
    const approveOk = await request(app)
      .post(`/api/approvals/${approval1Id}/approve`)
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'Verified vendor invoice' });
    expect(approveOk.status).toBe(200);
    const approved = (approveOk.body as ApiSuccess<ApprovalData>).data;
    expect(approved.status).toBe('APPROVED');
    expect(approved.invoice.status).toBe('APPROVED');

    // Replay blocked
    const replayRes = await request(app)
      .post(`/api/approvals/${approval1Id}/approve`)
      .set('Authorization', `Bearer ${approver2Token}`)
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(replayRes.status).toBe(409);
    expect((replayRes.body as ApiFailure).error.code).toBe('APPROVAL_ALREADY_DECIDED');

    // Verify audit events recorded
    const audits = await prisma.auditEvent.findMany({
      where: { workspaceId: ws1Id },
      select: { action: true },
    });
    const actions = audits.map((a) => a.action);
    expect(actions).toContain('POLICY_UPDATED');
    expect(actions).toContain('INVOICE_BLOCKED');
    expect(actions).toContain('APPROVAL_REQUESTED');
    expect(actions).toContain('APPROVAL_UNAUTHORIZED_ATTEMPT');
    expect(actions).toContain('APPROVAL_GRANTED');
  });

  it('prevents conflicting concurrent decisions, supports rejection & multi-approver, and invalidates stale policies', async () => {
    const createAndEvaluate = async (invNum: string, amount: string): Promise<string> => {
      const invRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', ws1Id)
        .send({ vendorId, invoiceNumber: invNum, amount });
      expect(invRes.status).toBe(201);
      const id = (invRes.body as ApiSuccess<{ id: string }>).data.id;

      const evalRes = await request(app)
        .post(`/api/invoices/${id}/evaluate`)
        .set('Authorization', `Bearer ${requesterToken}`)
        .set('x-workspace-id', ws1Id);
      expect(evalRes.status).toBe(200);
      return id;
    };

    // Unevaluated DRAFT cannot skip policy evaluation directly into submit
    const rawDraftRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ vendorId, invoiceNumber: `M5-INV-SKIP-${runId}`, amount: '150.00' });
    const rawDraftId = (rawDraftRes.body as ApiSuccess<{ id: string }>).data.id;
    const skipEvalSubmit = await request(app)
      .post(`/api/invoices/${rawDraftId}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(skipEvalSubmit.status).toBe(409);
    expect((skipEvalSubmit.body as ApiFailure).error.code).toBe('INVALID_STATE_TRANSITION');

    // 1. Concurrent approve vs reject race condition test
    const inv2Id = await createAndEvaluate(`M5-INV-2-${runId}`, '400.00');

    const sub2Res = await request(app)
      .post(`/api/invoices/${inv2Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(sub2Res.status).toBe(201);
    const app2Id = (sub2Res.body as ApiSuccess<ApprovalData>).data.id;

    const [rApprove, rReject] = await Promise.all([
      request(app)
        .post(`/api/approvals/${app2Id}/approve`)
        .set('Authorization', `Bearer ${approver1Token}`)
        .set('x-workspace-id', ws1Id)
        .send({ reason: 'Race approve' }),
      request(app)
        .post(`/api/approvals/${app2Id}/reject`)
        .set('Authorization', `Bearer ${approver2Token}`)
        .set('x-workspace-id', ws1Id)
        .send({ reason: 'Race reject' }),
    ]);
    expect([rApprove.status, rReject.status].sort()).toEqual([200, 409]);

    // 2. Rejected invoice cannot be approved
    const inv3Id = await createAndEvaluate(`M5-INV-3-${runId}`, '450.00');
    const sub3Res = await request(app)
      .post(`/api/invoices/${inv3Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(sub3Res.status).toBe(201);
    const app3Id = (sub3Res.body as ApiSuccess<ApprovalData>).data.id;

    const rejRes = await request(app)
      .post(`/api/approvals/${app3Id}/reject`)
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'Missing PO number' });
    expect(rejRes.status).toBe(200);
    expect((rejRes.body as ApiSuccess<ApprovalData>).data.invoice.status).toBe('REJECTED');

    const approveRejected = await request(app)
      .post(`/api/approvals/${app3Id}/approve`)
      .set('Authorization', `Bearer ${approver2Token}`)
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(approveRejected.status).toBe(409);

    // 3. Multi-approver (minApprovers = 2) + stale policy invalidation
    await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        maxSinglePaymentLimit: '5000',
        requireApprovalAbove: '100',
        autoApproveLimit: '0',
        minApprovers: 2,
      });

    const inv4Id = await createAndEvaluate(`M5-INV-4-${runId}`, '600.00');
    const sub4Res = await request(app)
      .post(`/api/invoices/${inv4Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(sub4Res.status).toBe(201);
    const app4Id = (sub4Res.body as ApiSuccess<ApprovalData>).data.id;

    // First approver votes -> stays PENDING_APPROVAL
    const vote1 = await request(app)
      .post(`/api/approvals/${app4Id}/approve`)
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'First sign-off' });
    expect(vote1.status).toBe(200);
    expect((vote1.body as ApiSuccess<ApprovalData>).data.status).toBe('PENDING');

    // Same approver cannot vote twice
    const dupVote = await request(app)
      .post(`/api/approvals/${app4Id}/approve`)
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(dupVote.status).toBe(409);
    expect((dupVote.body as ApiFailure).error.code).toBe('DUPLICATE_APPROVAL_DECISION');

    // Second approver completes approval
    const vote2 = await request(app)
      .post(`/api/approvals/${app4Id}/approve`)
      .set('Authorization', `Bearer ${approver2Token}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'Second sign-off' });
    expect(vote2.status).toBe(200);
    expect((vote2.body as ApiSuccess<ApprovalData>).data.status).toBe('APPROVED');
    expect((vote2.body as ApiSuccess<ApprovalData>).data.invoice.status).toBe('APPROVED');

    // 4. Stale policy change invalidates pending approval
    const inv5Id = await createAndEvaluate(`M5-INV-5-${runId}`, '800.00');
    const sub5Res = await request(app)
      .post(`/api/invoices/${inv5Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    expect(sub5Res.status).toBe(201);
    const app5Id = (sub5Res.body as ApiSuccess<ApprovalData>).data.id;

    // Admin lowers spending limit below 800
    await request(app)
      .put('/api/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({
        maxSinglePaymentLimit: '500',
        requireApprovalAbove: '100',
        autoApproveLimit: '0',
        minApprovers: 1,
      });

    const staleApprove = await request(app)
      .post(`/api/approvals/${app5Id}/approve`)
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(staleApprove.status).toBe(409);
    expect((staleApprove.body as ApiFailure).error.code).toBe('STALE_POLICY_EVALUATION');

    const cancelledApproval = await request(app)
      .get(`/api/approvals/${app5Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id);
    expect(cancelledApproval.status).toBe(200);
    expect((cancelledApproval.body as ApiSuccess<ApprovalData>).data.status).toBe('CANCELLED');
  });

  it('enforces ADMIN self-approval block, concurrent submit/approve safety, vendor-unapproval block, and audit immutability', async () => {
    // 1. ADMIN creates & submits invoice -> ADMIN cannot self-approve (SELF_APPROVAL_FORBIDDEN)
    const adminInvRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ vendorId, invoiceNumber: `M5-ADMIN-SELF-${runId}`, amount: '200.00' });
    expect(adminInvRes.status).toBe(201);
    const adminInvId = (adminInvRes.body as ApiSuccess<{ id: string }>).data.id;

    const evalRes = await request(app)
      .post(`/api/invoices/${adminInvId}/evaluate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id);
    expect(evalRes.status).toBe(200);

    // Concurrent submit race: exactly 1 succeeds (201), 1 fails (409)
    const [subA, subB] = await Promise.all([
      request(app)
        .post(`/api/invoices/${adminInvId}/submit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', ws1Id),
      request(app)
        .post(`/api/invoices/${adminInvId}/submit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-workspace-id', ws1Id),
    ]);
    expect([subA.status, subB.status].sort()).toEqual([201, 409]);
    const winnerSub = subA.status === 201 ? subA : subB;
    const adminAppId = (winnerSub.body as ApiSuccess<ApprovalData>).data.id;

    // ADMIN self-approval blocked by policy even with ADMIN role
    const adminSelfApprove = await request(app)
      .post(`/api/approvals/${adminAppId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ reason: 'Admin trying to bypass self-approval' });
    expect(adminSelfApprove.status).toBe(403);
    expect((adminSelfApprove.body as ApiFailure).error.code).toBe('SELF_APPROVAL_FORBIDDEN');

    // 2. Concurrent approve vs approve by two distinct approvers (minApprovers = 1)
    const [appVoteA, appVoteB] = await Promise.all([
      request(app)
        .post(`/api/approvals/${adminAppId}/approve`)
        .set('Authorization', `Bearer ${approver1Token}`)
        .set('x-workspace-id', ws1Id)
        .send({ reason: 'Approver 1 race' }),
      request(app)
        .post(`/api/approvals/${adminAppId}/approve`)
        .set('Authorization', `Bearer ${approver2Token}`)
        .set('x-workspace-id', ws1Id)
        .send({ reason: 'Approver 2 race' }),
    ]);
    expect([appVoteA.status, appVoteB.status].sort()).toEqual([200, 409]);

    const decisionsCount = await prisma.approvalDecision.count({
      where: { approvalRequestId: adminAppId },
    });
    expect(decisionsCount).toBe(1);

    // 3. Unapproving vendor after submission blocks pending approval
    const inv6Res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ vendorId, invoiceNumber: `M5-VEN-BLOCK-${runId}`, amount: '250.00' });
    const inv6Id = (inv6Res.body as ApiSuccess<{ id: string }>).data.id;
    await request(app)
      .post(`/api/invoices/${inv6Id}/evaluate`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    const sub6Res = await request(app)
      .post(`/api/invoices/${inv6Id}/submit`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .set('x-workspace-id', ws1Id);
    const app6Id = (sub6Res.body as ApiSuccess<ApprovalData>).data.id;

    // Admin blocks vendor before approval completes
    await request(app)
      .patch(`/api/vendors/${vendorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ isApproved: false });

    const approveBlockedVendor = await request(app)
      .post(`/api/approvals/${app6Id}/approve`)
      .set('Authorization', `Bearer ${approver1Token}`)
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(approveBlockedVendor.status).toBe(409);
    expect((approveBlockedVendor.body as ApiFailure).error.code).toBe('STALE_POLICY_EVALUATION');

    const inv6After = await request(app)
      .get(`/api/invoices/${inv6Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id);
    expect((inv6After.body as ApiSuccess<{ status: string }>).data.status).toBe('BLOCKED');

    // 4. Ordinary users cannot modify audit history
    const auditPatch = await request(app)
      .patch('/api/audit/some-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-workspace-id', ws1Id)
      .send({ action: 'TAMPERED' });
    expect(auditPatch.status).toBe(404);
  });
});
