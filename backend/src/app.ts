import crypto from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { createDocsRouter, sendOpenApiSpecHandler } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { apiRateLimiter } from './middleware/rate-limit.middleware.js';
import { approvalsRouter } from './modules/approvals/approvals.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { invoicesRouter } from './modules/invoices/invoices.routes.js';
import { paymentsRouter } from './modules/payments/payments.routes.js';
import { policiesRouter } from './modules/policies/policies.routes.js';
import { stellarRouter } from './modules/stellar/stellar.routes.js';
import { vendorsRouter } from './modules/vendors/vendors.routes.js';
import { workspacesRouter } from './modules/workspaces/workspaces.routes.js';
import { logger } from './utils/logger.js';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.FRONTEND_ORIGIN,
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
    }),
  );

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => {
        const headerId = req.headers['x-request-id'];
        if (typeof headerId === 'string' && headerId.trim().length > 0) {
          return headerId.trim();
        }
        return crypto.randomUUID();
      },
    }),
  );

  app.use((req, res, next) => {
    if (typeof req.id === 'string' || typeof req.id === 'number') {
      res.setHeader('X-Request-Id', String(req.id));
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use('/api', apiRateLimiter);

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/workspaces', workspacesRouter);
  app.use('/api/policies', policiesRouter);
  app.use('/api/vendors', vendorsRouter);
  app.use('/api/invoices', invoicesRouter);
  app.use('/api/approvals', approvalsRouter);
  app.use('/api/stellar', stellarRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/audit', auditRouter);
  app.get('/api/docs.json', sendOpenApiSpecHandler);
  app.use('/api/docs', createDocsRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
