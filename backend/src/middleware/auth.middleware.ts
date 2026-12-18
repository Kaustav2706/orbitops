import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { prisma } from '../config/database.js';
import { asyncHandler } from '../utils/async-handler.js';
import { UnauthorizedError } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    throw new UnauthorizedError('Missing Authorization header', 'UNAUTHORIZED');
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1] || parts[1].trim().length === 0) {
    throw new UnauthorizedError(
      'Authorization header must use Bearer token format',
      'INVALID_AUTH_HEADER',
    );
  }

  return parts[1].trim();
}

export const requireAuth: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req);
    const claims = verifyAccessToken(token);

    const user = await prisma.user.findUnique({
      where: { id: claims.userId },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('Authenticated user no longer exists', 'UNAUTHORIZED');
    }

    req.user = user;
    next();
  },
);
