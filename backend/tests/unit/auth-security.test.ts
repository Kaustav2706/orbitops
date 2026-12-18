import { WorkspaceRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { requireRoles } from '../../src/middleware/role.middleware.js';
import { ForbiddenError, UnauthorizedError } from '../../src/utils/errors.js';
import { signAccessToken, verifyAccessToken } from '../../src/utils/jwt.js';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';

describe('password hashing (Argon2id)', () => {
  it('hashes passwords with Argon2id and verifies correctly', async () => {
    const hash = await hashPassword('OrbitOps!2026');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(hash, 'OrbitOps!2026')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'WrongPassword!')).resolves.toBe(false);
  });

  it('returns false safely on malformed hash strings', async () => {
    await expect(verifyPassword('not-a-valid-hash', 'anything')).resolves.toBe(false);
  });
});

describe('JWT access tokens', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const email = 'alice@orbitops.test';

  it('signs and verifies valid access tokens', () => {
    const token = signAccessToken({ userId, email });
    const claims = verifyAccessToken(token);
    expect(claims).toEqual({ userId, email });
  });

  it('rejects expired tokens with TOKEN_EXPIRED', () => {
    const expiredToken = signAccessToken({ userId, email }, { expiresIn: '-10s' });
    try {
      verifyAccessToken(expiredToken);
      expect.fail('Expected verifyAccessToken to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(UnauthorizedError);
      expect((err as UnauthorizedError).code).toBe('TOKEN_EXPIRED');
    }
  });

  it('rejects tampered or wrong-secret tokens with INVALID_TOKEN', () => {
    const wrongSecretToken = signAccessToken(
      { userId, email },
      { secret: 'another-secret-with-at-least-32-characters-here' },
    );
    try {
      verifyAccessToken(wrongSecretToken);
      expect.fail('Expected verifyAccessToken to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(UnauthorizedError);
      expect((err as UnauthorizedError).code).toBe('INVALID_TOKEN');
    }
  });
});

describe('RBAC requireRoles middleware', () => {
  it('allows matching roles and blocks disallowed roles', () => {
    const middleware = requireRoles(WorkspaceRole.ADMIN, WorkspaceRole.APPROVER);
    const nextAllow = vi.fn<(err?: unknown) => void>();
    const fakeRes = null as unknown as Response;

    const allowedReq = {
      workspace: { id: 'w1', name: 'Ops', role: WorkspaceRole.APPROVER },
    } as unknown as Request;
    middleware(allowedReq, fakeRes, nextAllow);
    expect(nextAllow).toHaveBeenCalledWith();

    const nextDeny = vi.fn<(err?: unknown) => void>();
    const deniedReq = {
      workspace: { id: 'w1', name: 'Ops', role: WorkspaceRole.VIEWER },
    } as unknown as Request;
    middleware(deniedReq, fakeRes, nextDeny);
    const err = nextDeny.mock.calls[0]?.[0];
    expect(err).toBeInstanceOf(ForbiddenError);
    expect((err as ForbiddenError).code).toBe('INSUFFICIENT_ROLE');
  });
});
