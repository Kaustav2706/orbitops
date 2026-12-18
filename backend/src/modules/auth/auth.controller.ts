import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { getCurrentUserProfile, loginUser, registerUser } from './auth.service.js';

export async function registerHandler(req: Request, res: Response): Promise<void> {
  const input = req.body as RegisterInput;
  const result = await registerUser(input);
  sendSuccess(res, result, 201);
}

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const input = req.body as LoginInput;
  const result = await loginUser(input);
  sendSuccess(res, result, 200);
}

export async function meHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  const profile = await getCurrentUserProfile(req.user.id);
  sendSuccess(res, profile, 200);
}
