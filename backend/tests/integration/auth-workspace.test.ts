import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { signAccessToken } from '../../src/utils/jwt.js';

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
  user: {
    id: string;
    name: string;
    email: string;
    passwordHash?: unknown;
  };
  workspaces: Array<{
    workspaceId: string;
    name: string;
    role: string;
  }>;
  accessToken: string;
  tokenType: string;
  expiresIn: string;
}

interface WorkspaceDetailData {
  id: string;
  name: string;
  role: string;
  memberCount: number;
}

interface MemberData {
  id: string;
  userId: string;
  role: string;
  user: {
    id: string;
    name: string;
    email: string;
    passwordHash?: unknown;
  };
}

describe('Auth & Workspace integration (PostgreSQL)', () => {
  const app = createApp();
  const runId = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  const aliceEmail = `alice-${runId}@orbitops.test`;
  const bobEmail = `bob-${runId}@orbitops.test`;
  const charlieEmail = `charlie-${runId}@orbitops.test`;
  const password = 'StrongPassword!2026';

  let aliceToken = '';
  let bobToken = '';
  let charlieToken = '';
  let aliceWorkspaceId = '';
  let bobMemberIdInAliceWs = '';
  let charlieMemberIdInAliceWs = '';
  let aliceMemberIdInAliceWs = '';

  afterAll(async () => {
    if (createdWorkspaceIds.length > 0) {
      await prisma.workspace.deleteMany({
        where: { id: { in: createdWorkspaceIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('registers users with Argon2id hashing and creates default ADMIN workspace without leaking passwordHash', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Admin',
        email: aliceEmail,
        password,
        workspaceName: `Alice Ops ${runId}`,
      });

    expect(res.status).toBe(201);
    const body = res.body as ApiSuccess<AuthResponseData>;
    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe(aliceEmail);
    expect(body.data.user.passwordHash).toBeUndefined();
    expect(body.data.workspaces).toHaveLength(1);
    expect(body.data.workspaces[0]?.role).toBe('ADMIN');
    expect(body.data.accessToken).toBeTruthy();

    aliceToken = body.data.accessToken;
    aliceWorkspaceId = body.data.workspaces[0]?.workspaceId ?? '';
    createdUserIds.push(body.data.user.id);
    createdWorkspaceIds.push(aliceWorkspaceId);

    // Confirm passwordHash stored in DB is Argon2id
    const dbUser = await prisma.user.findUnique({ where: { id: body.data.user.id } });
    expect(dbUser?.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('rejects duplicate email registration and extra injected fields', async () => {
    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Duplicate',
      email: aliceEmail,
      password,
    });
    expect(dupRes.status).toBe(409);
    expect((dupRes.body as ApiFailure).error.code).toBe('EMAIL_ALREADY_EXISTS');

    const extraFieldRes = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: bobEmail,
      password,
      role: 'ADMIN',
    });
    expect(extraFieldRes.status).toBe(400);
    expect((extraFieldRes.body as ApiFailure).error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in valid users and rejects invalid credentials', async () => {
    const bobReg = await request(app).post('/api/auth/register').send({
      name: 'Bob Builder',
      email: bobEmail,
      password,
    });
    expect(bobReg.status).toBe(201);
    const bobData = (bobReg.body as ApiSuccess<AuthResponseData>).data;
    bobToken = bobData.accessToken;
    createdUserIds.push(bobData.user.id);
    if (bobData.workspaces[0]?.workspaceId) {
      createdWorkspaceIds.push(bobData.workspaces[0].workspaceId);
    }

    const charlieReg = await request(app).post('/api/auth/register').send({
      name: 'Charlie Viewer',
      email: charlieEmail,
      password,
    });
    expect(charlieReg.status).toBe(201);
    const charlieData = (charlieReg.body as ApiSuccess<AuthResponseData>).data;
    charlieToken = charlieData.accessToken;
    createdUserIds.push(charlieData.user.id);
    if (charlieData.workspaces[0]?.workspaceId) {
      createdWorkspaceIds.push(charlieData.workspaces[0].workspaceId);
    }

    const loginRes = await request(app).post('/api/auth/login').send({
      email: aliceEmail.toUpperCase(),
      password,
    });
    expect(loginRes.status).toBe(200);
    const loginBody = loginRes.body as ApiSuccess<AuthResponseData>;
    expect(loginBody.data.user.passwordHash).toBeUndefined();
    expect(loginBody.data.accessToken).toBeTruthy();

    const wrongPassRes = await request(app).post('/api/auth/login').send({
      email: aliceEmail,
      password: 'WrongPassword123',
    });
    expect(wrongPassRes.status).toBe(401);
    expect((wrongPassRes.body as ApiFailure).error.code).toBe('INVALID_CREDENTIALS');

    const unknownEmailRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: `nobody-${runId}@orbitops.test`,
        password,
      });
    expect(unknownEmailRes.status).toBe(401);
    expect((unknownEmailRes.body as ApiFailure).error.code).toBe('INVALID_CREDENTIALS');
  });

  it('enforces JWT authentication on GET /api/auth/me including expired tokens', async () => {
    const okRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(okRes.status).toBe(200);
    const okBody = okRes.body as ApiSuccess<{
      user: { email: string; passwordHash?: unknown };
      workspaces: Array<{ workspaceId: string; role: string }>;
    }>;
    expect(okBody.data.user.email).toBe(aliceEmail);
    expect(okBody.data.user.passwordHash).toBeUndefined();
    expect(okBody.data.workspaces[0]?.workspaceId).toBe(aliceWorkspaceId);

    const noAuthRes = await request(app).get('/api/auth/me');
    expect(noAuthRes.status).toBe(401);

    const expiredToken = signAccessToken(
      { userId: createdUserIds[0] ?? crypto.randomUUID(), email: aliceEmail },
      { expiresIn: '-5s' },
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect((expiredRes.body as ApiFailure).error.code).toBe('TOKEN_EXPIRED');

    const invalidRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(invalidRes.status).toBe(401);
    expect((invalidRes.body as ApiFailure).error.code).toBe('INVALID_TOKEN');
  });

  it('isolates workspaces and enforces RBAC on workspace membership management', async () => {
    // Bob cannot access Alice's workspace
    const crossRead = await request(app)
      .get(`/api/workspaces/${aliceWorkspaceId}`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(crossRead.status).toBe(403);
    expect((crossRead.body as ApiFailure).error.code).toBe('WORKSPACE_ACCESS_DENIED');

    // Alice creates an additional workspace
    const secondWsRes = await request(app)
      .post('/api/workspaces')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: `Alice Treasury ${runId}` });
    expect(secondWsRes.status).toBe(201);
    const secondWsId = (secondWsRes.body as ApiSuccess<{ id: string }>).data.id;
    createdWorkspaceIds.push(secondWsId);

    // Alice (ADMIN) adds Bob as REQUESTER and Charlie as VIEWER
    const addBobRes = await request(app)
      .post(`/api/workspaces/${aliceWorkspaceId}/members`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ email: bobEmail, role: 'REQUESTER' });
    expect(addBobRes.status).toBe(201);
    bobMemberIdInAliceWs = (addBobRes.body as ApiSuccess<MemberData>).data.id;

    const addCharlieRes = await request(app)
      .post(`/api/workspaces/${aliceWorkspaceId}/members`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ email: charlieEmail, role: 'VIEWER' });
    expect(addCharlieRes.status).toBe(201);
    charlieMemberIdInAliceWs = (addCharlieRes.body as ApiSuccess<MemberData>).data.id;

    // Header/param workspace mismatch rejected
    const mismatchRes = await request(app)
      .get(`/api/workspaces/${aliceWorkspaceId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('x-workspace-id', secondWsId);
    expect(mismatchRes.status).toBe(400);
    expect((mismatchRes.body as ApiFailure).error.code).toBe('WORKSPACE_ID_MISMATCH');

    // Bob (REQUESTER) and Charlie (VIEWER) can read workspace & members, but cannot manage members
    const bobReadRes = await request(app)
      .get(`/api/workspaces/${aliceWorkspaceId}`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(bobReadRes.status).toBe(200);
    expect((bobReadRes.body as ApiSuccess<WorkspaceDetailData>).data.role).toBe('REQUESTER');

    const membersRes = await request(app)
      .get(`/api/workspaces/${aliceWorkspaceId}/members`)
      .set('Authorization', `Bearer ${charlieToken}`);
    expect(membersRes.status).toBe(200);
    const members = (membersRes.body as ApiSuccess<MemberData[]>).data;
    expect(members).toHaveLength(3);
    expect(members.every((m) => m.user.passwordHash === undefined)).toBe(true);
    aliceMemberIdInAliceWs = members.find((m) => m.user.email === aliceEmail)?.id ?? '';

    const bobTriesUpdate = await request(app)
      .patch(`/api/workspaces/${aliceWorkspaceId}/members/${charlieMemberIdInAliceWs}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ role: 'ADMIN' });
    expect(bobTriesUpdate.status).toBe(403);
    expect((bobTriesUpdate.body as ApiFailure).error.code).toBe('INSUFFICIENT_ROLE');

    const charlieTriesRemove = await request(app)
      .delete(`/api/workspaces/${aliceWorkspaceId}/members/${bobMemberIdInAliceWs}`)
      .set('Authorization', `Bearer ${charlieToken}`);
    expect(charlieTriesRemove.status).toBe(403);
    expect((charlieTriesRemove.body as ApiFailure).error.code).toBe('INSUFFICIENT_ROLE');

    // Last ADMIN protection
    const demoteLastAdmin = await request(app)
      .patch(`/api/workspaces/${aliceWorkspaceId}/members/${aliceMemberIdInAliceWs}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ role: 'APPROVER' });
    expect(demoteLastAdmin.status).toBe(400);
    expect((demoteLastAdmin.body as ApiFailure).error.code).toBe('LAST_ADMIN_REQUIRED');

    // Alice promotes Bob to APPROVER and removes Charlie
    const promoteBob = await request(app)
      .patch(`/api/workspaces/${aliceWorkspaceId}/members/${bobMemberIdInAliceWs}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ role: 'APPROVER' });
    expect(promoteBob.status).toBe(200);
    expect((promoteBob.body as ApiSuccess<MemberData>).data.role).toBe('APPROVER');

    const removeCharlie = await request(app)
      .delete(`/api/workspaces/${aliceWorkspaceId}/members/${charlieMemberIdInAliceWs}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(removeCharlie.status).toBe(200);

    // Charlie immediately loses access to Alice's workspace
    const charlieAfterRemoval = await request(app)
      .get(`/api/workspaces/${aliceWorkspaceId}`)
      .set('Authorization', `Bearer ${charlieToken}`);
    expect(charlieAfterRemoval.status).toBe(403);
    expect((charlieAfterRemoval.body as ApiFailure).error.code).toBe('WORKSPACE_ACCESS_DENIED');
  });
});
