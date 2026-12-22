---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
# Coding Conventions

**Analysis Date:** 2026-12-22

## Naming Patterns

**Files:**
- Backend modules use kebab-case with role suffixes under `backend/src/modules/<feature>/`:
  - Routes: `<feature>.routes.ts` (e.g., `backend/src/modules/policies/policies.routes.ts`, `backend/src/modules/invoices/invoices.routes.ts`)
  - Controllers: `<feature>.controller.ts` (e.g., `backend/src/modules/payments/payments.controller.ts`)
  - Zod schemas: `<feature>.schemas.ts` (e.g., `backend/src/modules/audit/audit.schemas.ts`)
  - Services: `<feature>.service.ts` (e.g., `backend/src/modules/policies/policies.service.ts`)
  - Domain helpers: descriptive kebab-case (e.g., `backend/src/modules/invoices/invoice-state-machine.ts`, `backend/src/modules/invoices/invoice-fingerprint.ts`, `backend/src/modules/policies/policy-evaluator.ts`, `backend/src/modules/receipts/receipts.pdf.ts`)
- Backend cross-cutting files use role suffixes: `*.middleware.ts` (`backend/src/middleware/`), `*.config.ts` (`backend/src/config/stellar.config.ts`), `*.job.ts` (`backend/src/jobs/payment-confirmation.job.ts`), `*.provider.ts` / `*.client.ts` (`backend/src/services/ai/`).
- Backend tests mirror layer/domain in kebab-case with `.test.ts` (e.g., `backend/tests/unit/money.test.ts`, `backend/tests/integration/payments-security.test.ts`, `backend/tests/e2e/stellar-testnet.test.ts`).
- Frontend React components and pages use PascalCase `.tsx` (`frontend/src/components/AppShell.tsx`, `frontend/src/components/Badge.tsx`, `frontend/src/pages/PoliciesPage.tsx`, `frontend/src/context/AuthContext.tsx`).
- Frontend non-component utilities and types use camelCase `.ts` (`frontend/src/lib/api.ts`, `frontend/src/lib/demoData.ts`, `frontend/src/lib/freighter.ts`, `frontend/src/lib/money.ts`, `frontend/src/lib/session.ts`, `frontend/src/lib/status.ts`, `frontend/src/types/api.ts`).
- Python `ai-service` files use snake_case `.py` (`ai-service/app/main.py`, `ai-service/app/config.py`, `ai-service/app/security.py`, `ai-service/app/ocr/document_reader.py`, `ai-service/app/providers/deterministic_parser.py`, `ai-service/tests/test_extraction.py`).

**Functions:**
- Backend & frontend: use `camelCase` for functions and utilities (`parseAmountToBaseUnits`, `evaluateInvoicePolicyPure`, `validateRequest`, `requireWorkspace`, `formatAmountDisplay`, `signPreparedXdrWithFreighter`).
- Express route handlers end with `Handler` (`getWorkspacePolicyHandler`, `preparePaymentHandler`, `listAuditEventsHandler`, `sendOpenApiSpecHandler`), except `getHealth` in `backend/src/modules/health/health.controller.ts`.
- Router exports use `<feature>Router` (`policiesRouter`, `invoicesRouter`, `paymentsRouter`, `approvalsRouter`).
- React components use PascalCase function declarations (`export function Badge`, `export function PoliciesPage`, `export function AuthProvider`).
- Python: use `snake_case` for functions and methods (`create_ai_app`, `extract_invoice`, `verify_internal_service_key`, `parse_exact_decimal_string`, `wrap_untrusted_document`).

**Variables & Constants:**
- Use `camelCase` for local variables and parameters in TypeScript, `snake_case` in Python.
- Use `UPPER_SNAKE_CASE` for module-level constants and configuration maps (`ASSET_DECIMAL_SCALE`, `ASSET_BASE_UNITS_PER_UNIT`, `ALLOWED_TRANSITIONS`, `TONE_CLASSES`, `INVOICE_STATUS_META`, `EXPECTED_TESTNET_PASSPHRASE`, `SYSTEM_EXTRACTION_PROMPT`, `INJECTION_PATTERNS`).
- Prefix intentionally unused parameters with `_` (enforced by `@typescript-eslint/no-unused-vars` with `argsIgnorePattern: '^_'`, `varsIgnorePattern: '^_'` in `backend/eslint.config.mjs` — e.g., `_next: NextFunction`, `_req: Request`, `_res: Response`).
- Prefix private Python instance attributes with `_` (`self._api_key`, `self._model`, `self._timeout`) and module-private helpers/constants with `_` (`_ALLOWED_MIME_BY_TYPE`, `_CURRENCY_CLEAN_RE`, `_convert_decimals_to_strings`).

**Types, Interfaces, Classes & Enums:**
- TypeScript: use `PascalCase` for interfaces, types, and classes (`AppError`, `SuccessEnvelope`, `ErrorEnvelope`, `WorkspacePolicyDto`, `UpdateWorkspacePolicyInput`, `ApiError`, `FreighterWalletState`).
- Suffix Zod-inferred input types with `Input` or `Query` (`UpdateWorkspacePolicyInput`, `ListAuditEventsQuery`, `PreparePaymentInput`, `SubmitPaymentInput`).
- Suffix API response transfer objects in backend services with `Dto` (`WorkspacePolicyDto`, `PolicyEvaluationRecordDto`, `PaymentReceiptDto`).
- Suffix error classes with `Error` extending `AppError` (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `UnprocessableEntityError`, `ServiceUnavailableError`, `BadGatewayError`, `GatewayTimeoutError`).
- Prisma enums and domain unions use `UPPER_SNAKE_CASE` string literals (`ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`, `NEEDS_CORRECTION`, `READY_FOR_APPROVAL`, `PAYMENT_PREPARED`, `RECONCILIATION_REQUIRED`).
- Python: use `PascalCase` for Pydantic models, ABCs, and exceptions (`Settings`, `ExtractedInvoiceFields`, `InvoiceExtractionResponse`, `AIProvider`, `ProviderError`, `GeminiProvider`).

## Code Style

**TypeScript Compiler Strictness:**
- `backend/tsconfig.json`:
  - `target: "ES2022"`, `module: "NodeNext"`, `moduleResolution: "NodeNext"`, `lib: ["ES2022"]`.
  - Strict flags enabled: `strict`, `noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `noImplicitThis`, `useUnknownInCatchVariables`, `alwaysStrict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `forceConsistentCasingInFileNames`, `esModuleInterop`, `resolveJsonModule`, `skipLibCheck`, `sourceMap`.
  - Because `exactOptionalPropertyTypes` is enabled, omit optional keys rather than passing `undefined` explicitly (e.g., spread conditional objects as in `backend/src/modules/payments/payments.controller.ts` or branch cleanly as in `backend/src/utils/response.ts`).
  - `backend/tsconfig.build.json` extends `tsconfig.json` and restricts compilation to `src/**/*.ts` excluding `tests`.
- `frontend/tsconfig.app.json`:
  - `target: "ES2022"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `allowImportingTsExtensions: true`, `isolatedModules: true`, `moduleDetection: "force"`, `jsx: "react-jsx"`, `noEmit: true`.
  - Strict flags enabled: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports`, `noImplicitReturns`, `noUncheckedIndexedAccess`. (Note: `exactOptionalPropertyTypes` is **not** enabled in frontend.)
- `frontend/tsconfig.node.json` covers `vite.config.ts` with `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`.

**Formatting:**
- `backend/.prettierrc`:
  ```json
  {
    "semi": true,
    "singleQuote": true,
    "trailingComma": "all",
    "printWidth": 100,
    "tabWidth": 2
  }
  ```
- `backend/.prettierignore` excludes `node_modules/`, `dist/`, `coverage/`, `pnpm-lock.yaml`, `prisma/migrations/`, and `uploads/`.
- Run `pnpm format` or `pnpm format:check` inside `backend/`.
- `frontend/` has **no** Prettier config and no format script. Match backend style manually (2-space indent, semicolons, single quotes, trailing commas, ~100 char width).
- `ai-service/` has **no** Black/Ruff config. Follow PEP 8 with 4-space indentation, double quotes, and full type annotations (`from typing import Annotated, Literal`, union syntax `str | None`).

**Linting:**
- `backend/eslint.config.mjs` uses ESLint 9 flat config combining:
  - `@eslint/js` `recommended`
  - `typescript-eslint` `strictTypeChecked` with `projectService: true`
  - `eslint-config-prettier` (disables formatting-conflicting lint rules)
  - Custom error-level rules:
    - `@typescript-eslint/no-unused-vars`: `['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }]`
    - `@typescript-eslint/consistent-type-imports`: `'error'`
    - `@typescript-eslint/no-floating-promises`: `'error'`
    - `@typescript-eslint/no-misused-promises`: `['error', { checksVoidReturn: { attributes: false } }]`
  - Ignores `dist/**`, `node_modules/**`, `coverage/**`, `prisma/migrations/**`, `eslint.config.mjs`.
  - Zero `eslint-disable`, `@ts-ignore`, or `@ts-expect-error` suppressions exist anywhere in `backend/src/`.
- `frontend/` has **no** ESLint/Biome config. Type safety is gated via `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc -b && vite build`).
- `ai-service/` has **no** Ruff, Flake8, or mypy config in `ai-service/pyproject.toml`.

## Import Organization

**Order:**
1. Node built-ins (using `node:` prefix in backend, e.g., `import crypto from 'node:crypto';`, `import http from 'node:http';`).
2. External packages (`express`, `zod`, `@prisma/client`, `@stellar/stellar-sdk`, `react`, `@tanstack/react-query`, `lucide-react`).
3. Internal relative imports (parent directories `../../` before siblings `./`).
4. In Python (`ai-service/`): standard library → blank line → third-party packages → blank line → local `app.*` imports.

**Type Imports:**
- Use `import type { ... }` or inline `type` specifier for type-only imports (`@typescript-eslint/consistent-type-imports` is enforced in backend and followed in frontend):
  ```ts
  import express, { type Express } from 'express';
  import type { NextFunction, Request, RequestHandler, Response } from 'express';
  ```

**Extensions & Path Aliases:**
- **Backend (`NodeNext`):** always append `.js` to relative TypeScript imports (`import { env } from './config/env.js';`, `import { sendSuccess } from '../../utils/response.js';`).
- **Frontend (`bundler`):** omit extensions on relative imports (`import { api } from '../lib/api';`, `import type { BadgeTone } from '../lib/status';`).
- **No path aliases** (`@/*`) are configured in either `backend/` or `frontend/`. Always use relative paths.
- **No barrel files:** zero `index.ts` files exist in `backend/src/` or `frontend/src/`. Import directly from the target module file.

## API Envelope & Error Handling

**Standard Response Envelopes (`backend/src/utils/response.ts`):**
- Always return responses via `sendSuccess` or `sendError` rather than raw `res.json(...)` (exception: `backend/src/modules/health/health.controller.ts` writes `HealthResponseBody` directly so `503` returns `{ success: false, data: { status: 'degraded', ... } }`):
  ```ts
  export interface SuccessEnvelope<T = unknown, M = Record<string, unknown>> {
    success: true;
    data: T;
    meta?: M;
  }

  export interface ErrorEnvelope {
    success: false;
    error: {
      code: string;
      message: string;
      details?: unknown;
    };
    requestId?: string;
  }
  ```
- Every request receives a correlation ID from `X-Request-Id` (or `crypto.randomUUID()`) via `pinoHttp` and echoes it on the response `X-Request-Id` header (`backend/src/app.ts`).
- Rate-limiter rejections in `backend/src/middleware/rate-limit.middleware.ts` emit the same `{ success: false, error: { code, message } }` shape.

**Backend Error Handling (`backend/src/utils/errors.ts`, `backend/src/middleware/error.middleware.ts`):**
- Throw typed subclasses of `AppError` with explicit HTTP status codes and `UPPER_SNAKE_CASE` error codes (`WORKSPACE_ACCESS_DENIED`, `INSUFFICIENT_ROLE`, `INVALID_STATE_TRANSITION`, `INVOICE_NOT_FOUND`, `CONCURRENT_INVOICE_MODIFICATION`).
- Wrap every async Express route handler with `asyncHandler` (`backend/src/utils/async-handler.ts`) so rejected promises flow to `errorHandler` without triggering `@typescript-eslint/no-floating-promises`.
- Central `errorHandler` translates:
  - `AppError` → `err.statusCode`, `err.code`, `err.message`, `err.details` (logs `warn` for `<500`, `error` for `>=500`).
  - `ZodError` → `400` `VALIDATION_ERROR` with mapped `{ path, message, code }[]` details.
  - `multer.MulterError` → `400` `FILE_TOO_LARGE` (for `LIMIT_FILE_SIZE`) or `INVALID_FILE_UPLOAD`.
  - `Prisma.PrismaClientKnownRequestError` → `409` `UNIQUE_CONSTRAINT_VIOLATION` (`P2002`), `404` `RECORD_NOT_FOUND` (`P2025`), or `500` `DATABASE_ERROR`.
  - Malformed JSON (`entity.parse.failed`) → `400` `INVALID_JSON`.
  - Unknown errors → `500` `INTERNAL_SERVER_ERROR` (hides raw message when `NODE_ENV === 'production'`).
- Use `notFoundHandler` as the terminal fallback returning `404` `ROUTE_NOT_FOUND`.

**Frontend Error Handling (`frontend/src/lib/api.ts`):**
- Convert all non-OK HTTP responses and network failures into `ApiError` instances preserving `status`, `code`, `requestId`, and `details`.
- `NETWORK_ERROR` uses `status: 0`.
- React mutations/pages store error state as `unknown` (`const [error, setError] = useState<unknown>(null);`) and render via `ErrorBanner` from `frontend/src/components/Feedback.tsx`.
- On `401` during `refreshSession`, `frontend/src/context/AuthContext.tsx` clears `localStorage` and resets auth state.

**Python `ai-service` Error Handling (`ai-service/app/main.py`, `ai-service/app/providers/base.py`):**
- Domain exceptions (`DocumentProcessingError`, `ProviderError`) carry `(code, message, status_code)` and are converted by `@app.exception_handler(...)` into `{ "success": False, "error": { "code": ..., "message": ... } }`.
- Request-boundary checks (auth, empty/oversized file, magic-byte/MIME mismatch, invalid `Content-Length`) raise FastAPI `HTTPException` with `detail={"code": "...", "message": "..."}`.
- Wrap provider/HTTP exceptions with `raise ProviderError(...) from exc` to preserve tracebacks.

## Validation Patterns

**Backend Request Validation (`backend/src/middleware/validate.middleware.ts`):**
- Validate `params`, `query`, and `body` in route definitions using `validateRequest({ params, query, body })`.
- Always call `.strict()` on Zod object schemas to reject unexpected/mass-assignment fields (e.g., `updateWorkspacePolicySchema` in `backend/src/modules/policies/policies.schemas.ts`, `listAuditEventsQuerySchema` in `backend/src/modules/audit/audit.schemas.ts`, `extractionResponseSchema` in `backend/src/services/ai/extraction.schemas.ts`).
- Use `.superRefine()` / `.refine()` for cross-field invariants (e.g., `autoApproveLimit <= requireApprovalAbove <= maxSinglePaymentLimit`, `from <= to`).
- Use `z.coerce.number().int()` for numeric query/env fields (`page`, `limit`, `PORT`).
- Always enforce authorization (`requireAuth`, `requireWorkspace([...])`) before `validateRequest` in route middleware chains (see `backend/src/modules/invoices/invoices.routes.ts`).
- Re-validate `req.user` and `req.workspace` guards inside controllers so TypeScript narrows optional `Express.Request` augmentations from `backend/src/types/express.d.ts`.

**Environment Validation (`backend/src/config/env.ts`, `ai-service/app/config.py`):**
- Backend parses `process.env` at startup through `parseEnv()` (Zod schema + `superRefine`), failing fast with formatted issue paths and hard-locking Stellar config to `testnet` (`Test SDF Network ; September 2015`).
- Python `ai-service` uses `pydantic-settings` `BaseSettings` (`Settings`) with `Field(...)` bounds, `extra="ignore"`, and `@model_validator(mode="after")` for provider API key checks.

**Exact Monetary Arithmetic (Cross-Cutting Rule):**
- **Never** use IEEE-754 floating-point math for monetary amounts anywhere in the stack.
- Backend: use `BigInt` asset base units (`10_000_000n` = 1 unit, 7 decimals) via `backend/src/utils/money.ts` (`parseAmountToBaseUnits`, `formatBaseUnitsToDecimal`, `addBaseUnits`, `subtractBaseUnits`, `compareBaseUnits`, `assertPositiveBaseUnits`). Zod schemas validate decimal strings with `parseAmountToBaseUnits`.
- Frontend: mirror exact `BigInt` helpers in `frontend/src/lib/money.ts` (`parseDecimalToBaseUnits`, `isValidPositiveDecimal`, `formatBaseUnitsDisplay`, `formatStroopsToXlm`).
- Python `ai-service`: Pydantic `DecimalString` (`BeforeValidator(parse_exact_decimal_string)` in `ai-service/app/schemas/extraction.py`) **explicitly rejects** Python `float` and `bool` values and caps precision at 7 decimal places. LLM JSON payloads are parsed with `json.loads(..., parse_float=Decimal, parse_int=Decimal)` in `ai-service/app/providers/base.py`.

**State Machine & Concurrency Guards:**
- Guard domain transitions through explicit transition tables (`backend/src/modules/invoices/invoice-state-machine.ts`, `backend/src/modules/payments/payment-state-machine.ts`) throwing `ConflictError` with code `INVALID_STATE_TRANSITION`.
- Use optimistic concurrency (`where: { id, workspaceId, version }`, `version: { increment: 1 }`) or `tx.invoice.updateMany` checks (throwing `CONCURRENT_INVOICE_MODIFICATION` when `count === 0`) inside `prisma.$transaction(...)` (see `backend/src/modules/policies/policies.service.ts`).
- Write append-only audit events inside the same transaction via `recordAuditEvent(tx, { ... })`.

**Python Pydantic Schemas (`ai-service/app/schemas/extraction.py`):**
- Set `model_config = ConfigDict(extra="forbid")` on all request/response models.
- Use `@field_validator` with `@classmethod` to normalize ISO dates and uppercase currency codes.
- Disable OpenAPI docs on the internal FastAPI app (`docs_url=None, redoc_url=None, openapi_url=None` in `ai-service/app/main.py`).

## Logging

**Framework:**
- Backend: `pino` + `pino-http` configured in `backend/src/utils/logger.ts`.
  - Automatically sets `level: 'silent'` when `NODE_ENV === 'test'`.
  - Redacts sensitive fields (`[REDACTED]`): `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-internal-service-key"]`, `password`, `passwordHash`, `secret`, `jwtSecret`, `aiServiceSecret`, `aiApiKey`, `databaseUrl`, `privateKey`, `seedPhrase`, `signedXdr`, `unsignedXdr`, `xdr`, `token`, `apiKey`.
  - Includes `base: { service: 'orbitops-backend', env: env.NODE_ENV }` and ISO timestamps.
  - Pass structured context object first: `logger.error({ err, requestId, path: req.originalUrl }, err.message)`.
- Python: stdlib `logging.getLogger("orbitops-ai-service")` with `extra={ "request_id": ..., "invoice_id": ..., "latency_ms": ... }`.
- **Zero `console.*` calls** exist in `backend/src/` or `frontend/src/`. Use `logger.*` in backend code.

## Comments

**When to Comment:**
- Reserve JSDoc/docstrings for invariants and non-obvious domain rules (e.g., 7-decimal Stellar base-unit math in `backend/src/utils/money.ts` and `frontend/src/lib/money.ts`, CSP relaxation for Swagger UI in `backend/src/docs/openapi.ts`, prompt-injection wrapping and float rejection in `ai-service/app/schemas/extraction.py`).
- Inline comments explain *why*, not *what* (e.g., `// Ignore storage errors (private browsing)` in `frontend/src/lib/session.ts`, `// Strip ASCII control characters other than newline/tab` in `ai-service/app/security.py`).
- Avoid noisy comments on self-documenting code. No `TODO`, `FIXME`, `HACK`, or `XXX` markers exist in `backend/src/`, `frontend/src/`, or `ai-service/app/`.

## Module Design

**Backend Layered Pattern:**
1. `*.routes.ts`: creates `Router()`, calls `router.use(requireAuth)` (when protected), composes `requireWorkspace(...)` → `validateRequest(...)` → `uploadSingleDocument` (when multipart) → `asyncHandler(*Handler)`, exports `<feature>Router`.
2. `*.controller.ts`: checks `req.user` / `req.workspace`, casts validated `req.body` / `req.query` to inferred Zod types, reads headers like `idempotency-key`, delegates to service, calls `sendSuccess`.
3. `*.schemas.ts`: defines `.strict()` Zod schemas and exports inferred types.
4. `*.service.ts`: encapsulates Prisma queries/transactions, DTO mapping (`toWorkspacePolicyDto`), state-machine checks, and `recordAuditEvent`.
5. `backend/src/docs/openapi.paths.ts` & `backend/src/docs/openapi.schemas.ts`: manually maintained OpenAPI 3.1.0 definitions matching Express routes.

**Backend Middleware Ordering (`backend/src/app.ts`):**
- `trust proxy` → `disable('x-powered-by')` → `helmet()` → `cors(...)` → `pinoHttp(...)` → `X-Request-Id` header echo → `express.json({ limit: '1mb' })` → `express.urlencoded(...)` → `/api` `apiRateLimiter` → feature routers → `/api/docs.json` & `/api/docs` → `notFoundHandler` → `errorHandler`.

## Frontend State & Styling Conventions

**Server State & Data Fetching:**
- Configure TanStack Query globally in `frontend/src/main.tsx` (`staleTime: 10_000`, `refetchOnWindowFocus: false`, `queries.retry: 1`, `mutations.retry: 0`).
- Key queries by entity and active workspace: `['policy', activeWorkspace?.id]` (see `frontend/src/pages/PoliciesPage.tsx`).
- Gate workspace-scoped queries with `enabled: Boolean(activeWorkspace)`.
- After mutations, invalidate affected query keys via `queryClient.invalidateQueries({ queryKey: [...] })`.
- On login, logout, or workspace switch, `frontend/src/context/AuthContext.tsx` calls `queryClient.clear()` to prevent cross-tenant cache leakage.

**API Client & Demo Mode (`frontend/src/lib/api.ts`, `frontend/src/lib/session.ts`):**
- Route all backend requests through the typed `api` singleton (which swaps transparently to `demoApi` from `frontend/src/lib/demoData.ts` when `VITE_DEMO_MODE=true`).
- Automatically inject `X-Request-Id`, `Authorization: Bearer <token>`, `x-workspace-id`, and `Idempotency-Key` (via `createIdempotencyKey(prefix)`).
- Persist only token, workspace ID, and workspace role in `localStorage` under `orbitops.*` keys, wrapped in `try/catch` for private-browsing safety.
- Mirror backend DTOs in `frontend/src/types/api.ts` and status badge metadata / role capability helpers (`canEditInvoices`, `canApproveInvoices`, `canExecutePayments`, `canViewAudit`, `canManageWorkspace`) in `frontend/src/lib/status.ts`.
- Keep wallet interactions non-custodial in `frontend/src/lib/freighter.ts`: verify Freighter `networkPassphrase === 'Test SDF Network ; September 2015'` and matching `expectedSourceWallet` before calling `signTransaction`.

**Styling (Tailwind CSS 3.4):**
- Use the custom warm-dark theme tokens defined in `frontend/tailwind.config.js`:
  - Neutrals: `canvas` (`#141312`), `surface` (`#1C1A18`, `hover`, `sunken`, `raised`), `border` (`#2E2A26`, `strong`, `subtle`), `ink` (`#F0ECE6`, `muted`, `dim`).
  - Accents: `terracotta` (`#D95D39`), `sage` (`#4D9E6E`), `ochre` (`#D99B26`), `crimson` (`#D64545`), `slate.accent` (`#5C7CFA`).
  - Typography: `font-sans` (`Inter`), `font-mono` (`JetBrains Mono`) for IDs, hashes, XDRs, and loader labels.
  - Radii & transitions: `rounded-card` (`8px`), `rounded-control` (`6px`), `duration-fast` (`150ms`).
- Prefer shared utility classes from `frontend/src/index.css` (`.card`, `.card-sunken`, `.input-base`, `.btn-primary`, `.btn-secondary`, `.btn-danger`, `.label-xs`, `.tabular`, `.skeleton`) and shared UI primitives (`frontend/src/components/Badge.tsx`, `Feedback.tsx`, `Modal.tsx`, `CopyButton.tsx`, `BrandMark.tsx`, `AppShell.tsx`).
- Use tabular numerals (`.tabular`) for monetary columns and status badges via `Badge` + `*_STATUS_META` records from `frontend/src/lib/status.ts`.

---

*Convention analysis: 2026-12-22*
