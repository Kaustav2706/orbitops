import { Router, type NextFunction, type Request, type Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiPaths } from './openapi.paths.js';
import { openApiComponents } from './openapi.schemas.js';

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'OrbitOps Backend API',
    version: '0.1.0',
    description: [
      'REST API for OrbitOps — AI-assisted procurement, deterministic policy governance, human approval workflow, and non-custodial Stellar Testnet USDC payments.',
      '',
      '**Security Principle:** AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.',
      '',
      '**Network Notice:** Stellar operations execute strictly against **Stellar Testnet** (`Test SDF Network ; September 2015`). Mainnet payments are disabled.',
    ].join('\n'),
  },
  servers: [
    {
      url: 'http://localhost:4000',
      description: 'Local development server',
    },
  ],
  tags: [
    { name: 'System', description: 'Service availability and database readiness' },
    { name: 'Auth', description: 'User registration, Argon2id login, JWT identity' },
    { name: 'Workspaces', description: 'Multi-tenant workspace & RBAC membership management' },
    { name: 'Policies', description: 'Workspace spending policies and deterministic evaluations' },
    { name: 'Vendors', description: 'Vendor registry and Stellar StrKey wallet governance' },
    { name: 'Invoices', description: 'Invoice lifecycle, private uploads, and full traceability' },
    { name: 'AI Extraction', description: 'Untrusted OCR/LLM extraction bridged to ai-service' },
    { name: 'Approvals', description: 'Human approval queue, voting, and rejection' },
    { name: 'Stellar (Testnet Only)', description: 'Testnet network & trustline readiness checks' },
    {
      name: 'Payments',
      description: 'Non-custodial Testnet USDC prepare, anti-tamper submit, verify',
    },
    { name: 'Receipts', description: 'Immutable payment receipts & PDF downloads' },
    { name: 'Audit', description: 'Append-only workspace audit log retrieval' },
  ],
  components: openApiComponents,
  paths: openApiPaths,
} as const;

export function sendOpenApiSpecHandler(_req: Request, res: Response): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).json(openApiDocument);
}

export function createDocsRouter(): Router {
  const router = Router();

  router.get('/openapi.json', sendOpenApiSpecHandler);

  // Relax inline script/style CSP strictly for Swagger UI static rendering.
  router.use((_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
    );
    next();
  });

  router.use(
    '/',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      explorer: false,
      customSiteTitle: 'OrbitOps API Docs (Testnet)',
      swaggerOptions: {
        persistAuthorization: true,
        validatorUrl: null,
      },
    }),
  );

  return router;
}
