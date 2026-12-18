import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { authRateLimiter } from '../../middleware/rate-limit.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { loginHandler, meHandler, registerHandler } from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.schemas.js';

const router = Router();

router.post(
  '/register',
  authRateLimiter,
  validateRequest({ body: registerSchema }),
  (req, res, next) => {
    void registerHandler(req, res).catch(next);
  },
);

router.post('/login', authRateLimiter, validateRequest({ body: loginSchema }), (req, res, next) => {
  void loginHandler(req, res).catch(next);
});

router.get('/me', requireAuth, (req, res, next) => {
  void meHandler(req, res).catch(next);
});

export const authRouter = router;
