import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { UnauthorizedError } from './errors.js';

const JWT_ISSUER = 'orbitops-backend';
const JWT_ALGORITHM = 'HS256' as const;

const tokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  iss: z.literal(JWT_ISSUER),
});

export interface AccessTokenClaims {
  userId: string;
  email: string;
}

export function signAccessToken(
  claims: AccessTokenClaims,
  options?: { secret?: string; expiresIn?: string },
): string {
  const secret = options?.secret ?? env.JWT_SECRET;
  const expiresIn = (options?.expiresIn ?? env.JWT_EXPIRES_IN) as SignOptions['expiresIn'];

  const signOptions: SignOptions = {
    algorithm: JWT_ALGORITHM,
    issuer: JWT_ISSUER,
    subject: claims.userId,
  };
  if (expiresIn !== undefined) {
    signOptions.expiresIn = expiresIn;
  }

  return jwt.sign({ email: claims.email }, secret, signOptions);
}

export function verifyAccessToken(
  token: string,
  secret: string = env.JWT_SECRET,
): AccessTokenClaims {
  let decoded: string | jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, secret, {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
    });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Access token has expired', 'TOKEN_EXPIRED');
    }
    throw new UnauthorizedError('Invalid access token', 'INVALID_TOKEN');
  }

  if (typeof decoded === 'string') {
    throw new UnauthorizedError('Invalid access token payload', 'INVALID_TOKEN');
  }

  const parsed = tokenPayloadSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new UnauthorizedError('Invalid access token claims', 'INVALID_TOKEN');
  }

  return {
    userId: parsed.data.sub,
    email: parsed.data.email,
  };
}
