---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
# Codebase Structure

**Analysis Date:** 2026-12-22

## Directory Layout

```text
orbitops/
├── backend/                          # Node.js / Express / TypeScript / Prisma API server
│   ├── prisma/
│   │   ├── schema.prisma             # PostgreSQL schema (enums, models, indexes, Decimal 18,7)
│   │   └── migrations/               # Chronological Prisma SQL migrations (init → m7)
│   ├── src/
│   │   ├── app.ts                    # Express app factory, middleware pipeline, route mounts
│   │   ├── server.ts                 # Process entrypoint, DB connect, worker start, graceful shutdown
│   │   ├── config/                   # Zod env validation, Prisma singleton, Stellar Testnet config
│   │   ├── docs/                     # OpenAPI 3.1 spec + Swagger UI router
│   │   ├── jobs/                     # In-process Stellar payment confirmation polling worker
│   │   ├── middleware/               # Auth, workspace/RBAC, Zod validation, upload, rate limit, errors
│   │   ├── modules/                  # Domain feature modules (controller/routes/schemas/service)
│   │   │   ├── approvals/            # Approval queue, quorum voting, reject workflow
│   │   │   ├── audit/                # Append-only redacted audit recorder & paginated query API
│   │   │   ├── auth/                 # Register, Argon2id login, JWT `/me`
│   │   │   ├── health/               # Liveness/DB readiness check
│   │   │   ├── invoices/             # Invoice CRUD, upload, extraction, fingerprint, state machine, history
│   │   │   ├── payments/             # Prepare/submit/verify payments & payment state machine
│   │   │   ├── policies/             # Workspace spending policy CRUD & pure evaluator
│   │   │   ├── receipts/             # Immutable receipt persistence & PDF generator
│   │   │   ├── stellar/              # Horizon gateway, tx builder, tx verifier, readiness endpoints
│   │   │   ├── vendors/              # Vendor registry & Stellar wallet approval governance
│   │   │   └── workspaces/           # Multi-tenant workspaces & RBAC member management
│   │   ├── services/
│   │   │   ├── ai/                   # Extraction provider interface, FastAPI client, mock, Zod schemas
│   │   │   └── storage/              # Private local disk storage with magic-byte verification
│   │   ├── types/                    # Express Request type augmentation (`req.user`, `req.workspace`)
│   │   └── utils/                    # Errors, JWT, Argon2id, BigInt money, StrKey, logger, response envelope
│   ├── tests/
│   │   ├── unit/                     # Pure unit tests (money, policy, AI, auth, stellar, audit)
│   │   ├── integration/              # Supertest + PostgreSQL integration suites
│   │   ├── e2e/                      # Live Stellar Testnet E2E test suite
│   │   └── setup.ts                  # Vitest test environment bootstrap
│   ├── uploads/                      # Runtime private upload root (`.gitkeep` committed)
│   ├── .env.example                  # Backend environment variable template
│   ├── eslint.config.mjs             # ESLint configuration
│   ├── package.json                  # Backend scripts & dependencies (pnpm)
│   ├── pnpm-lock.yaml                # Backend lockfile
│   ├── tsconfig.json                 # TypeScript configuration
│   ├── vitest.config.ts              # Unit + integration Vitest config
│   └── vitest.testnet.config.ts      # Live Testnet E2E Vitest config
├── frontend/                         # React 19 / Vite / TypeScript / Tailwind SPA
│   ├── src/
│   │   ├── main.tsx                  # React root + QueryClientProvider
│   │   ├── App.tsx                   # BrowserRouter, route table, RequireAuth / RequireWorkspace
│   │   ├── index.css                 # Tailwind directives & design tokens
│   │   ├── vite-env.d.ts             # Vite client env type definitions
│   │   ├── components/               # Shared layout shell, badges, modals, search, feedback widgets
│   │   ├── context/                  # AuthContext (JWT, workspace selection, role state)
│   │   ├── lib/                      # API client, Freighter adapter, session, money, status, format, demoData
│   │   ├── pages/                    # 12 route-level page components
│   │   └── types/                    # TypeScript mirrors of backend DTOs & enums (`api.ts`)
│   ├── .env.example                  # Frontend environment variable template (`VITE_API_BASE_URL`, `VITE_DEMO_MODE`)
│   ├── index.html                    # Vite HTML shell
│   ├── package.json                  # Frontend scripts & dependencies (npm)
│   ├── package-lock.json             # Frontend lockfile
│   ├── postcss.config.js             # PostCSS config
│   ├── tailwind.config.js            # Tailwind theme config
│   ├── tsconfig.json                 # Root TS project references
│   ├── tsconfig.app.json             # App TS compiler options
│   ├── tsconfig.node.json            # Node/Vite TS compiler options
│   └── vite.config.ts                # Vite dev/build config (port 5173, no API proxy)
├── ai-service/                       # Stateless Python / FastAPI OCR & LLM extraction service
│   ├── app/
│   │   ├── main.py                   # FastAPI app factory, `/health`, `/internal/v1/extract-invoice`
│   │   ├── config.py                 # Pydantic Settings loader & provider validation
│   │   ├── security.py               # Constant-time internal key check, magic bytes, injection guard
│   │   ├── ocr/                      # PyMuPDF reader, OpenCV preprocessing, PaddleOCR/RapidOCR engine
│   │   ├── providers/                # Base LLM prompt/parser, deterministic mock, OpenAI, Gemini
│   │   └── schemas/                  # Strict Pydantic extraction schemas (`extra="forbid"`)
│   ├── tests/                        # Pytest suite (`conftest.py`, `test_extraction.py`)
│   ├── .env.example                  # AI service environment variable template
│   ├── pyproject.toml                # Python package dependencies & pytest config
│   └── README.md                     # Service run/OCR notes
├── docs/
│   └── handover/                     # Handover guides & integration contracts (7 markdown files)
├── .planning/                        # GSD project planning state, contracts, and codebase map
│   └── codebase/                     # Generated codebase analysis documents (`ARCHITECTURE.md`, `STRUCTURE.md`)
├── .agents/                          # Local agent skills and GSD core workflow references
├── .gitignore                        # Root ignore rules
├── README.md                         # Minimal root README
└── skills-lock.json                  # Installed agent skills lock metadata
```

## Directory Purposes

**`backend/src/modules/`:**
- Purpose: Domain-driven feature modules implementing the REST API and business logic.
- Contains: Consistent file roles per module — `*.routes.ts` (Express router + middleware), `*.controller.ts` (HTTP handlers calling `sendSuccess`), `*.schemas.ts` (Zod validation), `*.service.ts` (orchestration + Prisma transactions), plus pure domain files where warranted.
- Key files:
  - `backend/src/modules/invoices/invoice-state-machine.ts`: Authoritative `InvoiceStatus` transition table.
  - `backend/src/modules/invoices/invoice-extraction.service.ts`: Idempotent upload → AI provider → DB extraction workflow.
  - `backend/src/modules/invoices/invoice-fingerprint.ts`: Duplicate invoice fingerprint computation.
  - `backend/src/modules/invoices/invoice-history.service.ts`: Cross-entity traceability aggregator (`GET /api/invoices/:id/history`).
  - `backend/src/modules/policies/policy-evaluator.ts`: Pure deterministic rule evaluation engine.
  - `backend/src/modules/payments/payment-state-machine.ts`: Authoritative `PaymentStatus` transition table.
  - `backend/src/modules/payments/payments.service.ts`: Prepare, anti-tamper submit, and Horizon verify orchestration.
  - `backend/src/modules/stellar/stellar.client.ts`: Horizon Testnet client (`StellarGateway` implementation).
  - `backend/src/modules/stellar/transaction-builder.ts`: Unsigned Testnet `USDC` payment XDR builder.
  - `backend/src/modules/stellar/transaction-verifier.ts`: Signed XDR intent verification & ledger confirmation verification.
  - `backend/src/modules/receipts/receipts.service.ts`: Receipt creation/status synchronization (strict confirmation gating).
  - `backend/src/modules/receipts/receipts.pdf.ts`: PDF receipt rendering.
  - `backend/src/modules/audit/audit.service.ts`: Secret-redacting append-only audit event writer & paginated reader.

**`backend/src/services/`:**
- Purpose: External I/O adapter boundary shared across modules.
- Contains: `ai/` (`ai.provider.ts`, `extraction.schemas.ts`, `fastapi-ai.client.ts`, `invoice-extractor.service.ts`, `mock-ai.provider.ts`) and `storage/` (`local-storage.service.ts`).
- Key files: `backend/src/services/ai/fastapi-ai.client.ts`, `backend/src/services/storage/local-storage.service.ts`.

**`backend/src/middleware/`:**
- Purpose: Reusable Express middleware for authentication, tenancy/RBAC, validation, file uploads, rate limiting, and error handling.
- Contains: `auth.middleware.ts`, `role.middleware.ts`, `validate.middleware.ts`, `upload.middleware.ts`, `rate-limit.middleware.ts`, `error.middleware.ts`.
- Key files: `backend/src/middleware/role.middleware.ts` (`x-workspace-id` resolution and `req.workspace` population).

**`backend/src/utils/`:**
- Purpose: Zero-domain shared helpers for security, money math, validation, logging, and responses.
- Contains: `async-handler.ts`, `errors.ts`, `jwt.ts`, `logger.ts`, `money.ts`, `password.ts`, `response.ts`, `stellar-address.ts`.
- Key files: `backend/src/utils/money.ts` (`BigInt` 7-decimal math), `backend/src/utils/errors.ts` (`AppError` subclasses).

**`backend/prisma/`:**
- Purpose: Relational schema definition and migration history.
- Contains: `schema.prisma` and 6 migrations (`20261218000000_init`, `m3_vendor_invoice_fields`, `m4_invoice_extraction_tracking`, `m5_policy_and_approvals`, `m7_audit_and_receipts`, `m6_stellar_payments`).
- Key files: `backend/prisma/schema.prisma`.

**`frontend/src/pages/`:**
- Purpose: Route-level screens corresponding 1:1 with `frontend/src/App.tsx` routes.
- Contains:
  - `LoginPage.tsx` (`/login`) — Sign-in and registration.
  - `WorkspacesPage.tsx` (`/workspaces`) — Workspace picker and creation.
  - `DashboardPage.tsx` (`/`) — Invoices operations queue.
  - `InvoiceIntakePage.tsx` (`/invoices/new`) — Draft creation and document upload.
  - `InvoiceReviewPage.tsx` (`/invoices/:id`) — Full-bleed split-pane extraction review, editing, policy evaluation, approval submission, and payment prep (largest frontend page).
  - `ApprovalsPage.tsx` (`/approvals`) — Pending queue and approval history.
  - `VendorsPage.tsx` (`/vendors`) — Vendor registry and wallet approval.
  - `PoliciesPage.tsx` (`/policies`) — Workspace spending policy configuration.
  - `PaymentsListPage.tsx` (`/payments`) — Payment executions listing.
  - `PaymentExecutionPage.tsx` (`/payments/:id`) — Freighter signing, Horizon polling, XDR export, receipt JSON/PDF download.
  - `AuditTrailPage.tsx` (`/audit`) — Paginated event ledger viewer.
  - `SettingsPage.tsx` (`/settings`) — Workspace settings and member RBAC management.

**`frontend/src/components/`:**
- Purpose: Shared UI chrome and primitives.
- Contains: `AppShell.tsx` (sidebar, breadcrumbs, workspace switcher, health indicator, `Cmd/Ctrl+K` trigger), `GlobalSearchModal.tsx`, `Badge.tsx`, `BrandMark.tsx`, `CopyButton.tsx`, `Feedback.tsx` (`CardSkeleton`, `EmptyState`, `ErrorBanner`), `Modal.tsx`.

**`frontend/src/lib/`:**
- Purpose: Client-side API integration, wallet integration, state persistence, and formatting.
- Contains: `api.ts` (typed REST client + demo switch), `demoData.ts` (in-memory mock API), `freighter.ts` (Freighter extension wrapper), `session.ts` (`localStorage` keys), `status.ts` (UI status metadata + RBAC helper predicates), `money.ts` (decimal/stroops formatting & validation), `format.ts` (dates, truncation, StrKey/GSTIN helpers).

**`ai-service/app/`:**
- Purpose: Isolated Python extraction microservice.
- Contains: `main.py`, `config.py`, `security.py`, `ocr/` (`document_reader.py`, `image_preprocess.py`, `paddle_ocr.py`), `providers/` (`base.py`, `deterministic_parser.py`, `gemini_provider.py`, `openai_provider.py`), `schemas/extraction.py`.

**`docs/handover/`:**
- Purpose: Operational and integration documentation produced at backend Milestone 8 handover.
- Contains: `API_INTEGRATION_GUIDE.md`, `BACKEND_ARCHITECTURE.md`, `DATABASE_SCHEMA_GUIDE.md`, `ENVIRONMENT_SETUP.md`, `KNOWN_LIMITATIONS.md`, `RUNBOOK.md`, `STELLAR_INTEGRATION_CONTRACT.md`.

**`.planning/`:**
- Purpose: Project planning state, roadmap, requirements, Freighter integration contract, and generated codebase map.
- Contains: `ARCHITECTURE.md`, `FREIGHTER-INTEGRATION-CONTRACT.md`, `MILESTONES.md`, `PROJECT.md`, `REQUIREMENTS.md`, `ROADMAP.md`, `STATE.md`, and `codebase/`.

## Key File Locations

**Entry Points:**
- `backend/src/server.ts`: Backend HTTP server startup and shutdown.
- `backend/src/app.ts`: Express app factory and `/api/*` mount table.
- `frontend/src/main.tsx`: React SPA mount + `QueryClientProvider`.
- `frontend/src/App.tsx`: Client router and auth/workspace guards.
- `ai-service/app/main.py`: FastAPI ASGI app (`app`).

**Configuration:**
- `backend/src/config/env.ts`: Backend Zod env schema & startup checks.
- `backend/src/config/database.ts`: Prisma client singleton & DB health probe.
- `backend/src/config/stellar.config.ts`: Testnet-locked Stellar SDK asset/endpoint config.
- `backend/.env.example`: Backend env template.
- `frontend/vite.config.ts`: Vite server/build config.
- `frontend/.env.example`: Frontend env template.
- `ai-service/app/config.py`: Pydantic settings loader.
- `ai-service/.env.example`: AI service env template.
- `ai-service/pyproject.toml`: Python dependencies & pytest config.

**Core Logic:**
- `backend/prisma/schema.prisma`: Canonical data model.
- `backend/src/modules/invoices/invoice-state-machine.ts`: Invoice state transitions.
- `backend/src/modules/payments/payment-state-machine.ts`: Payment state transitions.
- `backend/src/modules/policies/policy-evaluator.ts`: Pure deterministic policy evaluator.
- `backend/src/modules/payments/payments.service.ts`: Non-custodial payment lifecycle.
- `backend/src/services/ai/fastapi-ai.client.ts`: Backend → AI service HTTP client.
- `frontend/src/lib/api.ts`: Frontend → Backend HTTP client.
- `frontend/src/lib/freighter.ts`: Browser wallet signing integration.
- `frontend/src/context/AuthContext.tsx`: Auth/workspace React context.

**API Docs:**
- `backend/src/docs/openapi.ts`: OpenAPI 3.1 root document & Swagger UI router.
- `backend/src/docs/openapi.paths.ts`: Path definitions.
- `backend/src/docs/openapi.schemas.ts`: Component schemas.

**Testing:**
- `backend/tests/setup.ts`: Backend test setup.
- `backend/tests/unit/`: 8 unit test files (`ai-extraction`, `audit-receipts`, `auth-security`, `env`, `money`, `policy-engine`, `stellar-payments`, `vendor-invoice-security`).
- `backend/tests/integration/`: 8 integration test files (`audit-receipts`, `auth-workspace`, `health`, `invoice-extraction`, `openapi-hardening`, `payments-security`, `policies-approvals`, `vendors-invoices`).
- `backend/tests/e2e/stellar-testnet.test.ts`: Live Stellar Testnet E2E test.
- `ai-service/tests/test_extraction.py` & `ai-service/tests/conftest.py`: Pytest extraction tests.
- `frontend/`: No automated test directory currently present.

## Naming Conventions

**Files:**
- Backend modules use dot-suffixed kebab-case: `<module>.routes.ts`, `<module>.controller.ts`, `<module>.schemas.ts`, `<module>.service.ts` (e.g., `backend/src/modules/payments/payments.service.ts`).
- Backend domain/helper files use kebab-case: `invoice-state-machine.ts`, `policy-evaluator.ts`, `local-storage.service.ts`, `stellar-address.ts`.
- Backend test files use `<feature>.test.ts` under `backend/tests/{unit,integration,e2e}/`.
- Frontend components, pages, and contexts use PascalCase `.tsx`: `InvoiceReviewPage.tsx`, `AppShell.tsx`, `AuthContext.tsx`.
- Frontend utility modules and types use camelCase `.ts`: `api.ts`, `demoData.ts`, `freighter.ts`, `session.ts`, `status.ts`.
- Python modules use snake_case `.py`: `document_reader.py`, `image_preprocess.py`, `deterministic_parser.py`, `test_extraction.py`.

**Directories:**
- Backend and AI service directories use lowercase kebab-case or single-word lowercase (`ai-service/`, `modules/invoices/`, `services/storage/`, `app/ocr/`).
- Frontend source directories use lowercase plural nouns (`components/`, `context/`, `lib/`, `pages/`, `types/`).

**Identifiers & Exports:**
- Backend ESM relative imports include `.js` extensions (e.g., `import { env } from './config/env.js';`).
- Backend controllers export `*Handler` functions (`listInvoicesHandler`, `preparePaymentHandler`).
- Backend routers export `<module>Router` (`invoicesRouter`, `paymentsRouter`).
- Frontend `localStorage` keys use the `orbitops.` prefix (`orbitops.accessToken`, `orbitops.workspaceId`, `orbitops.workspaceRole`).
- API wire fields use camelCase between `frontend/` and `backend/`, and snake_case between `backend/` and `ai-service/` (`invoice_id`, `vendor_name`, `total_amount`, `extraction_method`, `latency_ms`).

## Where to Add New Code

**New Backend API Feature / Resource:**
- Module folder: `backend/src/modules/<feature>/` with `<feature>.routes.ts`, `<feature>.controller.ts`, `<feature>.schemas.ts`, `<feature>.service.ts`.
- Mount router in: `backend/src/app.ts` under `/api/<feature>`.
- Document endpoints in: `backend/src/docs/openapi.paths.ts` and `backend/src/docs/openapi.schemas.ts`.
- Schema changes: `backend/prisma/schema.prisma` + new migration via `pnpm prisma:migrate`.
- Tests: `backend/tests/unit/` and `backend/tests/integration/`.

**New Frontend Page:**
- Page component: `frontend/src/pages/<Name>Page.tsx`.
- Register route inside `AppRoutes` in: `frontend/src/App.tsx` wrapped in `<RequireAuth>` or `<RequireWorkspace>`.
- Add navigation item and breadcrumb entry in: `frontend/src/components/AppShell.tsx`.
- Add API methods in: `frontend/src/lib/api.ts` (and matching demo stub in `frontend/src/lib/demoData.ts` to keep `typeof realApi` parity).
- Add DTO types in: `frontend/src/types/api.ts`.

**New Shared Frontend Widget:**
- Implementation: `frontend/src/components/<Name>.tsx`.

**New Backend AI Provider or Storage Driver:**
- AI provider adapter: `backend/src/services/ai/<name>.provider.ts`, implement `AIExtractionProvider`, wire into `getAIExtractionProvider()` (`backend/src/services/ai/invoice-extractor.service.ts`) and `env.ts`.
- Storage driver: `backend/src/services/storage/<name>-storage.service.ts`, wire via `STORAGE_DRIVER` in `backend/src/config/env.ts`.

**New AI Service Extraction Provider:**
- Provider class: `ai-service/app/providers/<name>_provider.py` subclassing `AIProvider` (`ai-service/app/providers/base.py`).
- Register in `get_provider()` inside `ai-service/app/main.py` and add literal option to `ai_provider` in `ai-service/app/config.py`.
- Add tests in: `ai-service/tests/test_extraction.py`.

**New Shared Backend Utility:**
- Implementation: `backend/src/utils/<name>.ts`.

## Special Directories

**`backend/uploads/`:**
- Purpose: Local private file storage root for uploaded invoice PDFs and images, partitioned by `<workspaceId>/<uuid>.<ext>`.
- Generated: Yes (at runtime via `local-storage.service.ts`).
- Committed: No (only `backend/uploads/.gitkeep` is committed).

**`backend/prisma/migrations/`:**
- Purpose: Ordered SQL DDL migration history applied via `prisma migrate deploy` / `dev`.
- Generated: Yes (by Prisma CLI).
- Committed: Yes.

**`.planning/codebase/`:**
- Purpose: Generated architecture, structure, stack, conventions, and concerns maps consumed by GSD planning/execution workflows.
- Generated: Yes (by `/gsd-map-codebase`).
- Committed: Orchestrator-managed.

**`docs/handover/`:**
- Purpose: Milestone 8 backend handover reference documentation and integration contracts.
- Generated: No (authored reference docs).
- Committed: Yes.

**`.agents/`:**
- Purpose: Local agent skills and GSD workflow tooling assets.
- Generated: Tool-managed.
- Committed: Tool-managed (referenced by `skills-lock.json`).

---

*Structure analysis: 2026-12-22*
