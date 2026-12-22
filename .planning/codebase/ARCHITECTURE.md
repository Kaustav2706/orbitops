---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
﻿<!-- refreshed: 2026-12-22 -->
# Architecture

**Analysis Date:** 2026-12-22

## System Overview

OrbitOps is a three-service procurement, policy governance, human approval, and non-custodial Stellar Testnet USDC payment system built around the security invariant: **AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.**

```text
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                       Presentation & Wallet Layer                       â”‚
â”‚  `frontend/` â€” React 19 + Vite SPA + TanStack Query + Tailwind CSS      â”‚
â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  â”‚
â”‚  â”‚  Route Pages (12)    â”‚ â”‚  `AuthContext.tsx`  â”‚ â”‚  `freighter.ts`  â”‚  â”‚
â”‚  â”‚  `frontend/src/pages`â”‚ â”‚  JWT + Workspace    â”‚ â”‚  Local Ed25519   â”‚  â”‚
â”‚  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â”‚  Testnet Signing â”‚  â”‚
â”‚             â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜            â””â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â”‚
â”‚                               â”‚                            â”‚            â”‚
â”‚                    REST + Bearer JWT +                     â”‚ XDR Sign   â”‚
â”‚                    `x-workspace-id` +                      â”‚ (browser   â”‚
â”‚                    `Idempotency-Key`                       â”‚ extension) â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                â–¼                            â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                        Backend API & Policy Core                        â”‚
â”‚  `backend/` â€” Express 4 + TypeScript (ESM) + Prisma 6 + Zod             â”‚
â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”   â”‚
â”‚  â”‚ Middleware: `helmet`, `cors`, `pinoHttp`, `apiRateLimiter`,      â”‚   â”‚
â”‚  â”‚ `requireAuth`, `requireWorkspace`, `validateRequest`, `multer`   â”‚   â”‚
â”‚  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜   â”‚
â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â” â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  â”‚
â”‚  â”‚ `invoices/`  â”‚ â”‚ `policies/`  â”‚ â”‚ `approvals/` â”‚ â”‚ `payments/`    â”‚  â”‚
â”‚  â”‚ + State Mach â”‚ â”‚ Pure Eval    â”‚ â”‚ Human Voting â”‚ â”‚ + `stellar/`   â”‚  â”‚
â”‚  â”‚ + Extraction â”‚ â”‚ Engine       â”‚ â”‚ + RBAC       â”‚ â”‚ + `receipts/`  â”‚  â”‚
â”‚  â””â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜ â””â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â”‚
â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”  â”‚
â”‚  â”‚ `audit/` (append-only) Â· `auth/` Â· `workspaces/` Â· `vendors/`     â”‚  â”‚
â”‚  â”‚ `jobs/payment-confirmation.job.ts` (optional in-process poller)   â”‚  â”‚
â”‚  â””â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”˜  â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
          â”‚                           â”‚                       â”‚
          â”‚ HTTP multipart            â”‚ Prisma ORM            â”‚ Horizon REST
          â”‚ `X-Internal-Service-Key`  â”‚ (Decimal 18,7)        â”‚ (Testnet only)
          â–¼                           â–¼                       â–¼
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”   â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”   â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  AI / OCR Service   â”‚   â”‚  PostgreSQL + Disk    â”‚   â”‚  Stellar Testnet  â”‚
â”‚  `ai-service/`      â”‚   â”‚  `prisma/schema.prismaâ”‚   â”‚  Horizon API      â”‚
â”‚  FastAPI + PyMuPDF  â”‚   â”‚  `backend/uploads/`   â”‚   â”‚  Circle USDC      â”‚
â”‚  + Paddle/RapidOCR  â”‚   â”‚  (private local disk) â”‚   â”‚  (Testnet issuer) â”‚
â”‚  + OpenAI/Gemini/   â”‚   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”‚    Mock providers   â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| Frontend App Router & Guards | Route tree, `RequireAuth`, and `RequireWorkspace` guards wrapping `AppShell` | `frontend/src/App.tsx` |
| Frontend API Client | Typed HTTP wrapper, `Authorization`, `x-workspace-id`, `Idempotency-Key`, `X-Request-Id`, error normalization, and `VITE_DEMO_MODE` switch | `frontend/src/lib/api.ts` |
| Frontend Session & Auth Context | Persists JWT, active workspace ID, and role in `localStorage`; hydrates via `GET /api/auth/me`; clears React Query cache on workspace/account switch | `frontend/src/context/AuthContext.tsx`, `frontend/src/lib/session.ts` |
| Freighter Wallet Adapter | Browser extension detection, Testnet passphrase enforcement, source wallet match check, and local XDR signing (`@stellar/freighter-api`) | `frontend/src/lib/freighter.ts` |
| Demo Mock API | In-memory fallback implementing the exact `realApi` contract when `VITE_DEMO_MODE=true` | `frontend/src/lib/demoData.ts` |
| Backend Server Bootstrap | Connects Prisma, optionally starts `paymentConfirmationWorker`, binds HTTP server (`requestTimeout: 60s`), handles graceful `SIGINT`/`SIGTERM` shutdown | `backend/src/server.ts` |
| Express App Pipeline | Security headers (`helmet`), CORS (`FRONTEND_ORIGIN`), `pinoHttp` request IDs, `1mb` JSON limit, rate limiting, and `/api/*` router mounting | `backend/src/app.ts` |
| Environment & Stellar Config | Fail-fast Zod startup validation locking `STELLAR_NETWORK='testnet'` and enforcing `JWT_SECRET`/`AI_SERVICE_SECRET` length | `backend/src/config/env.ts`, `backend/src/config/stellar.config.ts` |
| Auth & Multi-Tenant RBAC | Bearer HS256 JWT verification (`requireAuth`) and `x-workspace-id` membership/role checks (`requireWorkspace`, `requireRoles`) | `backend/src/middleware/auth.middleware.ts`, `backend/src/middleware/role.middleware.ts` |
| Invoice Lifecycle & State Machine | Draft/CRUD, private disk uploads, fingerprint dedupe, extraction orchestration, strict status transitions, full traceability history | `backend/src/modules/invoices/invoices.service.ts`, `backend/src/modules/invoices/invoice-state-machine.ts`, `backend/src/modules/invoices/invoice-history.service.ts` |
| Extraction Bridge & Provider Factory | Selects `MockAIProvider` or `FastApiAIProvider` via `AI_DRIVER`; validates untrusted upstream JSON with strict Zod schemas | `backend/src/services/ai/invoice-extractor.service.ts`, `backend/src/services/ai/fastapi-ai.client.ts`, `backend/src/services/ai/extraction.schemas.ts` |
| Deterministic Policy Engine | Pure rule evaluation returning `ALLOWED`, `NEEDS_APPROVAL`, or `BLOCKED` with reason codes and immutable `PolicySnapshot` | `backend/src/modules/policies/policy-evaluator.ts`, `backend/src/modules/policies/policies.service.ts` |
| Human Approval Queue | Enforces self-approval policy, `minApprovers` quorum, transactional `ApprovalDecision` inserts, and state promotion to `APPROVED`/`REJECTED` | `backend/src/modules/approvals/approvals.service.ts` |
| Non-Custodial Payment Engine | Prepares unsigned USDC XDR, verifies signed XDR intent against tampering, broadcasts to Horizon, verifies ledger settlement, enforces `PaymentStatus` transitions | `backend/src/modules/payments/payments.service.ts`, `backend/src/modules/payments/payment-state-machine.ts` |
| Stellar SDK Gateway & Verifiers | Testnet Horizon calls with timeouts, error code mapping, unsigned tx construction, and signed/ledger tx verification | `backend/src/modules/stellar/stellar.client.ts`, `backend/src/modules/stellar/transaction-builder.ts`, `backend/src/modules/stellar/transaction-verifier.ts` |
| Background Confirmation Worker | Optional in-process interval poller (`STELLAR_CONFIRMATION_WORKER_ENABLED=true`) verifying `SUBMITTED` and `RECONCILIATION_REQUIRED` payments | `backend/src/jobs/payment-confirmation.job.ts` |
| Receipts & PDF Generator | Idempotent `PaymentReceipt` generation (never `CONFIRMED` without `transactionHash` + `confirmedAt`) and downloadable PDF rendering | `backend/src/modules/receipts/receipts.service.ts`, `backend/src/modules/receipts/receipts.pdf.ts` |
| Append-Only Audit Ledger | Records sanitized, secret-redacted domain events inside DB transactions; exposes paginated read-only API for `ADMIN`/`APPROVER` | `backend/src/modules/audit/audit.service.ts`, `backend/src/modules/audit/audit.routes.ts` |
| Private Local Storage | Magic-byte signature check (`pdf`, `png`, `jpeg`, `webp`), filename sanitization, workspace-scoped UUID storage keys under `UPLOAD_DIR` | `backend/src/services/storage/local-storage.service.ts` |
| OpenAPI 3.1 Documentation | Serves machine-readable spec at `/api/docs.json` and `/api/docs/openapi.json` plus Swagger UI at `/api/docs` | `backend/src/docs/openapi.ts`, `backend/src/docs/openapi.paths.ts`, `backend/src/docs/openapi.schemas.ts` |
| AI/OCR Extraction Microservice | Stateless FastAPI app authenticating via `X-Internal-Service-Key`, enforcing magic-byte/MIME/page/pixel limits, running PyMuPDF â†’ OpenCV â†’ OCR â†’ LLM/mock extraction | `ai-service/app/main.py`, `ai-service/app/security.py`, `ai-service/app/ocr/document_reader.py` |
| AI/OCR Providers | Abstract LLM JSON parser with `<UNTRUSTED_INVOICE_DOCUMENT>` nonce wrapping; OpenAI, Gemini, and deterministic mock implementations | `ai-service/app/providers/base.py`, `ai-service/app/providers/openai_provider.py`, `ai-service/app/providers/gemini_provider.py`, `ai-service/app/providers/deterministic_parser.py` |

## Pattern Overview

**Overall:** Modular Layered Monolith (`backend/`) + Decoupled Stateless Extraction Microservice (`ai-service/`) + SPA Client (`frontend/`) with Non-Custodial Browser Signing.

**Key Characteristics:**
- **Zero-trust AI boundary:** Extraction outputs are treated as untrusted data. `ai-service/` wraps document text in random-nonce `<UNTRUSTED_INVOICE_DOCUMENT>` delimiters, detects prompt-injection patterns, and returns strict Pydantic models (`extra="forbid"`). `backend/` re-validates the response with Zod (`strict()`) before persisting, and deterministic policy rules always gate workflow progression.
- **Non-custodial wallet custody:** Neither `backend/` nor `ai-service/` ever stores or accepts Stellar secret keys. Unsigned XDR envelopes are constructed server-side, signed locally in the browser by Freighter (`@stellar/freighter-api`), and re-verified byte-for-field against the prepared intent before Horizon broadcast.
- **Exact fixed-point arithmetic:** All monetary amounts use PostgreSQL `Decimal(18, 7)` and backend `BigInt` base units (`10_000_000n` per unit, matching Stellar's 7-decimal precision) in `backend/src/utils/money.ts`. Python extraction rejects raw floats in `ai-service/app/schemas/extraction.py`.
- **Workspace multi-tenancy by default:** Every business table (`Vendor`, `Invoice`, `WorkspacePolicy`, `PolicyEvaluation`, `ApprovalRequest`, `ApprovalDecision`, `Payment`, `PaymentReceipt`, `AuditEvent`) carries `workspaceId` and is queried exclusively through `req.workspace.id` populated by `requireWorkspace`.
- **Optimistic concurrency & idempotency:** Mutable workflow entities (`Invoice`, `WorkspacePolicy`, `ApprovalRequest`, `Payment`) carry integer `version` columns. Extraction and payment preparation accept idempotency keys (`Idempotency-Key` header or body field) backed by database unique constraints.
- **Uniform response envelope:** All JSON responses follow `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? }, requestId? }` via `backend/src/utils/response.ts`.

## Layers

### Frontend SPA Layer
- **Purpose:** Render procurement queues, split-pane invoice review, policy configuration, approval actions, Freighter signing UI, receipt downloads, and audit logs.
- **Location:** `frontend/src/`
- **Contains:** Route pages (`frontend/src/pages/`), reusable UI shell & widgets (`frontend/src/components/`), auth/workspace state (`frontend/src/context/AuthContext.tsx`), API/wallet/formatting helpers (`frontend/src/lib/`), DTO types (`frontend/src/types/api.ts`).
- **Depends on:** Backend REST API (`VITE_API_BASE_URL`, default `http://localhost:4000`) and browser Freighter extension (`@stellar/freighter-api`).
- **Used by:** End users (Admins, Requesters, Approvers, Viewers).

### HTTP Transport & Middleware Layer
- **Purpose:** Security hardening, CORS, structured logging, rate limiting, JWT authentication, workspace scoping, Zod validation, and centralized error serialization.
- **Location:** `backend/src/app.ts`, `backend/src/middleware/`
- **Contains:** `auth.middleware.ts`, `role.middleware.ts`, `validate.middleware.ts`, `upload.middleware.ts`, `rate-limit.middleware.ts`, `error.middleware.ts`.
- **Depends on:** `backend/src/config/`, `backend/src/utils/`.
- **Used by:** All route files under `backend/src/modules/*/*.routes.ts`.

### Feature Module Layer (Controller â†’ Service â†’ Pure Domain Logic)
- **Purpose:** Encapsulate domain workflows with clear separation between HTTP translation (`*.controller.ts`), Zod request schemas (`*.schemas.ts`), Prisma/orchestration logic (`*.service.ts`), and pure deterministic logic (`invoice-state-machine.ts`, `payment-state-machine.ts`, `policy-evaluator.ts`, `invoice-fingerprint.ts`, `transaction-builder.ts`, `transaction-verifier.ts`).
- **Location:** `backend/src/modules/`
- **Contains:** `auth/`, `workspaces/`, `policies/`, `vendors/`, `invoices/`, `approvals/`, `stellar/`, `payments/`, `receipts/`, `audit/`, `health/`.
- **Depends on:** `backend/src/config/database.ts`, `backend/src/services/`, `backend/src/utils/`.
- **Used by:** `backend/src/app.ts` and `backend/src/jobs/payment-confirmation.job.ts`.

### Infrastructure Adapter Layer
- **Purpose:** Isolate external I/O boundaries behind swappable adapters.
- **Location:** `backend/src/services/`, `backend/src/modules/stellar/stellar.client.ts`, `backend/src/jobs/`
- **Contains:** AI provider factory (`invoice-extractor.service.ts`, `fastapi-ai.client.ts`, `mock-ai.provider.ts`), private local filesystem storage (`local-storage.service.ts`), Stellar Horizon gateway (`stellar.client.ts`), and background confirmation worker (`payment-confirmation.job.ts`).
- **Depends on:** Node filesystem/fetch, `@stellar/stellar-sdk`, `backend/src/config/`.
- **Used by:** Feature services (`invoices`, `payments`, `stellar`).

### AI / OCR Microservice Layer
- **Purpose:** Stateless, bounded-concurrency document text extraction (native PDF text, OpenCV preprocessing, OCR fallback) and structured JSON extraction.
- **Location:** `ai-service/app/`
- **Contains:** FastAPI app (`main.py`), internal auth & injection guards (`security.py`), OCR pipeline (`ocr/`), LLM/mock providers (`providers/`), Pydantic contract schemas (`schemas/extraction.py`).
- **Depends on:** PyMuPDF (`fitz`), OpenCV, Pillow, `rapidocr-onnxruntime` (or optional `paddleocr`), `httpx`, external LLM APIs when `AI_PROVIDER` is `openai` or `gemini`.
- **Used by:** Exclusively `backend/src/services/ai/fastapi-ai.client.ts`.

## Data Flow

### Primary Request Path: Frontend â†’ Backend â†’ PostgreSQL

1. Browser user triggers an action in a page component (e.g., `frontend/src/pages/InvoiceReviewPage.tsx`).
2. TanStack Query calls a method on `api` (`frontend/src/lib/api.ts`). When `VITE_DEMO_MODE=true`, `demoApi` (`frontend/src/lib/demoData.ts`) handles the call in memory; otherwise `requestJson`/`requestBlob` sends `fetch()` to `${API_BASE_URL}/api/...` with:
   - `X-Request-Id: <uuid>`
   - `Authorization: Bearer <localStorage orbitops.accessToken>` (unless `skipAuth: true`)
   - `x-workspace-id: <localStorage orbitops.workspaceId>` (unless `workspaceScoped: false`)
   - `Idempotency-Key: <prefix-uuid>` (on extract, submit-approval, approve, reject, prepare, submit-payment)
   - `Content-Type: application/json` (omitted for `FormData` uploads)
3. Express pipeline (`backend/src/app.ts`) enforces `helmet`, `cors` against `FRONTEND_ORIGIN`, `pinoHttp` request ID echoing (`X-Request-Id`), body parsing (`1mb` limit), and `apiRateLimiter`.
4. Route middleware runs `requireAuth` (`backend/src/middleware/auth.middleware.ts`), `requireWorkspace` (`backend/src/middleware/role.middleware.ts`), optional `uploadSingleDocument` (`backend/src/middleware/upload.middleware.ts`), and `validateRequest` (Zod).
5. Controller delegates to the module service, which executes Prisma queries/transactions scoped to `req.workspace.id` and records append-only `AuditEvent` entries via `recordAuditEvent` (`backend/src/modules/audit/audit.service.ts`).
6. Controller returns `{ success: true, data }` (`backend/src/utils/response.ts`), or `errorHandler` (`backend/src/middleware/error.middleware.ts`) maps `AppError`, `ZodError`, `MulterError`, and Prisma errors to `{ success: false, error, requestId }`.

### Frontend â†” Backend Integration Contract

- **No Vite dev proxy:** `frontend/vite.config.ts` does not proxy `/api`; frontend calls `API_BASE_URL` cross-origin directly. Backend `FRONTEND_ORIGIN` must match the frontend origin.
- **Auth transport:** Pure Bearer JWT in `localStorage` (`orbitops.accessToken`). Note: `frontend/src/lib/api.ts` does not send `credentials: 'include'`, even though backend CORS enables `credentials: true` (`backend/src/app.ts:28-33`).
- **Workspace routing:** Routes under `/api/workspaces/:workspaceId/*` validate `workspaceId` from URL params (`workspaceScoped: false` in `api.ts`). All other protected resource routes (`/api/policies`, `/api/vendors`, `/api/invoices`, `/api/approvals`, `/api/stellar/accounts/check`, `/api/payments`, `/api/audit`) require the `x-workspace-id` header (`resolveWorkspaceId` in `backend/src/middleware/role.middleware.ts:10-33`).
- **1:1 route coverage:** Every method in `frontend/src/lib/api.ts` maps directly to a mounted router in `backend/src/app.ts` (`/api/health`, `/api/auth`, `/api/workspaces`, `/api/policies`, `/api/vendors`, `/api/invoices`, `/api/approvals`, `/api/stellar`, `/api/payments`, `/api/audit`).
- **DTO parity:** `frontend/src/types/api.ts` mirrors backend DTOs and Prisma enums manually (no shared workspace package). Note `AuthWorkspaceSummary` supports both `name` and `workspaceName` for defensive normalization in `AuthContext.tsx:52-58`; backend `auth.service.ts:21-26` returns `name`.

### Invoice Document Extraction Flow: Backend â†” AI Service

1. Frontend uploads a PDF/PNG/JPEG/WEBP file via `POST /api/invoices/:id/upload` (`multer` memory buffer capped at `MAX_UPLOAD_MB`). `local-storage.service.ts` verifies magic bytes (`%PDF-`, PNG, JPEG, `RIFF....WEBP`), sanitizes the filename, and writes to `UPLOAD_DIR/<workspaceId>/<uuid>.<ext>`.
2. Frontend triggers `POST /api/invoices/:id/extract` with `Idempotency-Key` header/body.
3. `invoice-extraction.service.ts` checks idempotency (`(invoiceId, idempotencyKey)` unique key), reads the private file buffer from disk, computes SHA-256, and calls `getAIExtractionProvider()` (`backend/src/services/ai/invoice-extractor.service.ts`).
4. When `AI_DRIVER=fastapi`, `FastApiAIProvider.extractInvoice()` (`backend/src/services/ai/fastapi-ai.client.ts:28-113`) sends:
   - `POST ${AI_SERVICE_URL}/internal/v1/extract-invoice`
   - `multipart/form-data` with fields `file`, `invoice_id`, `mime_type`
   - Headers: `X-Internal-Service-Key: <AI_SERVICE_SECRET>` and `X-Request-Id: <reqId>`
   - `AbortController` timeout at `AI_SERVICE_TIMEOUT_MS` (default `45000` ms)
5. `ai-service/app/main.py` verifies `X-Internal-Service-Key` via constant-time `hmac.compare_digest` (`ai-service/app/security.py:19-28`), enforces bounded upload reads, re-checks magic bytes and MIME match, acquires `asyncio.Semaphore(max_concurrent_extractions)`, and runs:
   - `extract_document_text` (`ai-service/app/ocr/document_reader.py`) in a worker thread via `anyio.to_thread.run_sync`: uses PyMuPDF native text when `>= 40` chars, otherwise renders pages at `pdf_render_dpi` and runs OpenCV preprocessing + `UnifiedOcrEngine` (`paddleocr` if installed, else `rapidocr-onnxruntime` fallback).
   - `detect_prompt_injection` (`ai-service/app/security.py:44-49`), appending `PROMPT_INJECTION_DETECTED` warning if matched.
   - Configured provider (`DeterministicMockProvider`, `OpenAIProvider`, or `GeminiProvider`). LLM providers wrap raw text in `<UNTRUSTED_INVOICE_DOCUMENT nonce="...">` tags and parse JSON with `Decimal` precision (`ai-service/app/providers/base.py`).
6. `ai-service` returns `InvoiceExtractionResponse` (`ai-service/app/schemas/extraction.py`). On errors, FastAPI `HTTPException` uses `{ detail: { code, message } }`, while custom handlers return `{ success: false, error: { code, message } }`; `FastApiAIProvider` handles both shapes and maps HTTP status codes (`504` â†’ `504`, `413` â†’ `400`, else `502`, timeout â†’ `504`, unreachable â†’ `503`).
7. `backend` strictly validates the JSON via `extractionResponseSchema` (`backend/src/services/ai/extraction.schemas.ts`), stores an `InvoiceExtraction` row, updates invoice fields and computes `invoiceFingerprint` for duplicate detection, and moves status to `EXTRACTED` or `NEEDS_CORRECTION` (e.g., confidence below `0.7`).

### Non-Custodial Freighter Signing & Stellar Settlement Flow

1. Approver/Admin opens an `APPROVED` invoice in `frontend/src/pages/InvoiceReviewPage.tsx`, checks account/trustline readiness via `POST /api/stellar/accounts/check` (`backend/src/modules/stellar/stellar.controller.ts`), and connects Freighter (`connectFreighterWallet`).
2. Frontend calls `POST /api/payments/:invoiceId/prepare` with `{ sourceWallet, idempotencyKey }`. Backend verifies role (`ADMIN`/`APPROVER`), policy compliance, approval satisfaction, and destination trustline, fetches the source account sequence from Horizon, builds an unsigned Testnet `USDC` payment XDR with time bounds and max fee (`backend/src/modules/stellar/transaction-builder.ts`), persists a `Payment` row in `PREPARED` status, and advances the invoice to `PAYMENT_PREPARED`.
3. On `frontend/src/pages/PaymentExecutionPage.tsx:161-210`, user triggers signing:
   - `connectFreighterWallet()` verifies extension presence, user approval, and Testnet passphrase (`Test SDF Network ; September 2015`).
   - `signPreparedXdrWithFreighter()` (`frontend/src/lib/freighter.ts:107-156`) re-checks Testnet passphrase, verifies the active Freighter public key equals `payment.sourceWallet`, and invokes `signTransaction(unsignedXdr, { networkPassphrase, address })` locally inside the extension.
   - *(Demo mode exception: when `VITE_DEMO_MODE=true`, signing is simulated as `${unsignedXdr}-demo-signed`.)*
4. Frontend posts `{ signedXdr }` to `POST /api/payments/:paymentId/submit`.
5. Backend calls `verifySignedTransactionIntent()` (`backend/src/modules/stellar/transaction-verifier.ts`) to confirm Testnet passphrase, non-FeeBump `Transaction`, exact source, sequence number, fee bound, unexpired time bounds, destination, asset/issuer, amount, and hash/signature validity before transitioning to `SUBMISSION_PENDING` and broadcasting via `stellarGateway` (`backend/src/modules/stellar/stellar.client.ts`).
6. Ambiguous network outcomes return HTTP `202` with status `RECONCILIATION_REQUIRED`. Successful Horizon submission returns `200` with status `SUBMITTED` (**never** `CONFIRMED` on submit alone).
7. Frontend polls `GET /api/payments/:id/verify` every `4.5s` while `SUBMITTED`/`RECONCILIATION_REQUIRED` (`PaymentExecutionPage.tsx:100-110`); optionally, `PaymentConfirmationWorker` (`backend/src/jobs/payment-confirmation.job.ts`) polls in the background. Only after Horizon confirms ledger inclusion and `verifyConfirmedLedgerTransaction` succeeds do `Payment` and `Invoice` transition to `CONFIRMED` and `PaymentReceipt` become eligible for `CONFIRMED` status (`backend/src/modules/receipts/receipts.service.ts:62-68`).
8. Users view immutable receipt JSON (`GET /api/payments/:paymentId/receipt`) or download a generated PDF (`GET /api/payments/:paymentId/receipt/download`).

## State Machines

### Invoice Lifecycle (`backend/src/modules/invoices/invoice-state-machine.ts`)

```text
DRAFT â—„â”€â”€â–º EXTRACTED â—„â”€â”€â–º NEEDS_CORRECTION â—„â”€â”€â–º BLOCKED
  â”‚             â”‚                 â”‚                â”‚
  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â–º READY_FOR_APPROVAL
                                                              â”‚
                                                              â–¼
                                                     PENDING_APPROVAL
                                                      â”‚            â”‚
                                           (reject)   â”‚            â”‚ (approve)
                                                      â–¼            â–¼
                                                  REJECTED     APPROVED â”€â”€â–º PAYMENT_PREPARED
                                                  (terminal)     â–²             â”‚      â”‚
                                                                 â”‚ (fail/reset)â”‚      â”‚ (submit)
                                                                 â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜      â–¼
                                                                                  SUBMITTED
                                                                                â”Œâ”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”
                                                                                â–¼            â–¼
                                                            RECONCILIATION_REQUIRED     CONFIRMED
                                                                  â”‚         â”‚           (terminal)
                                                                  â–¼         â–¼
                                                              CONFIRMED   FAILED â”€â”€â–º APPROVED / RECONCILIATION_REQUIRED
```

Self-transitions are permitted on `DRAFT`, `EXTRACTED`, `NEEDS_CORRECTION`, `BLOCKED`, `READY_FOR_APPROVAL`, and `PENDING_APPROVAL` to support iterative edits, re-extractions, and re-evaluations. `APPROVED` can revert to `BLOCKED` if policy re-check fails before payment preparation. `REJECTED` and `CONFIRMED` are terminal states.

### Payment Lifecycle (`backend/src/modules/payments/payment-state-machine.ts`)

| From | Allowed Next States |
|------|---------------------|
| `PREPARED` | `SUBMISSION_PENDING`, `EXPIRED`, `FAILED` |
| `SUBMISSION_PENDING` | `SUBMITTED`, `CONFIRMED`, `FAILED`, `RECONCILIATION_REQUIRED` |
| `SUBMITTED` | `CONFIRMED`, `FAILED`, `RECONCILIATION_REQUIRED`, `EXPIRED` |
| `RECONCILIATION_REQUIRED` | `CONFIRMED`, `FAILED` |
| `CONFIRMED` | *(terminal)* |
| `FAILED` | *(terminal)* |
| `EXPIRED` | *(terminal)* |

## Key Abstractions

**`AIExtractionProvider` (`backend/src/services/ai/ai.provider.ts`):**
- Purpose: Decouples invoice extraction orchestration from the underlying extraction backend.
- Implementations: `FastApiAIProvider` (`backend/src/services/ai/fastapi-ai.client.ts`), `MockAIProvider` (`backend/src/services/ai/mock-ai.provider.ts`).
- Factory: `getAIExtractionProvider()` in `backend/src/services/ai/invoice-extractor.service.ts`.

**`AIProvider` (`ai-service/app/providers/base.py`):**
- Purpose: Abstract Python interface for structured invoice field extraction with shared untrusted-data prompt framing and strict Decimal JSON parsing.
- Implementations: `DeterministicMockProvider`, `OpenAIProvider`, `GeminiProvider`.

**`StellarGateway` (`backend/src/modules/stellar/stellar.types.ts`):**
- Purpose: Dependency-injectable interface over Horizon REST operations, enabling deterministic unit/integration tests without live Testnet calls.
- Implementation: `stellarGateway` singleton in `backend/src/modules/stellar/stellar.client.ts`.

**Pure Policy Evaluator (`backend/src/modules/policies/policy-evaluator.ts`):**
- Purpose: Side-effect-free function `evaluateInvoicePolicyPure()` that evaluates vendor approval, duplicate fingerprint, extraction completeness, currency/asset allowlists, and `BigInt` spending thresholds, producing deterministic reason codes and an immutable `PolicySnapshot`.

**`BigInt` Base-Unit Money (`backend/src/utils/money.ts` & `frontend/src/lib/money.ts`):**
- Purpose: Eliminates IEEE-754 floating-point rounding across all financial comparisons and XDR formatting by representing Stellar 7-decimal amounts as exact `BigInt` integers (`ASSET_BASE_UNITS_PER_UNIT = 10_000_000n`).

## Entry Points

- **Frontend SPA:** `frontend/src/main.tsx` â†’ `frontend/src/App.tsx` (mounts `QueryClientProvider`, `BrowserRouter`, `AuthProvider`, and route guards).
- **Backend API Server:** `backend/src/server.ts` â†’ `createApp()` (`backend/src/app.ts`) (connects Prisma, optionally starts `PaymentConfirmationWorker`, listens on `env.PORT`, default `4000`).
- **AI/OCR Microservice:** `ai-service/app/main.py` (`app = create_ai_app()`, run via Uvicorn on `HOST:PORT`, default `127.0.0.1:8000`).
- **Background Worker:** `PaymentConfirmationWorker` in `backend/src/jobs/payment-confirmation.job.ts` (enabled when `NODE_ENV !== 'test'` and `STELLAR_CONFIRMATION_WORKER_ENABLED=true`).

## Architectural Constraints

- **Stellar Testnet Lock:** `backend/src/config/env.ts` restricts `STELLAR_NETWORK` to literal `'testnet'` and `STELLAR_NETWORK_PASSPHRASE` to `'Test SDF Network ; September 2015'`. Mainnet execution is blocked at startup.
- **In-Process Single-Replica Assumptions:**
  - `PaymentConfirmationWorker` (`backend/src/jobs/payment-confirmation.job.ts`) tracks retry counts in an in-memory `Map` and polls on an in-process timer. Run it on only one replica.
  - `apiRateLimiter` and `authRateLimiter` (`backend/src/middleware/rate-limit.middleware.ts`) use default in-memory stores per Node process.
  - `local-storage.service.ts` writes uploaded documents to local disk (`UPLOAD_DIR`). Horizontal scaling requires swapping in an object-store driver.
- **Threading & Concurrency:**
  - Node backend runs single-threaded event loop; `multer` buffers uploads in memory (`MAX_UPLOAD_MB`).
  - Python `ai-service` bounds parallel extraction work with `asyncio.Semaphore(max_concurrent_extractions)` and offloads CPU-bound PDF/OpenCV/OCR work to worker threads via `anyio.to_thread.run_sync`.
- **Global Singletons:** `prisma` (`backend/src/config/database.ts`), `env` (`backend/src/config/env.ts`), `stellarConfig` (`backend/src/config/stellar.config.ts`), `stellarGateway` (`backend/src/modules/stellar/stellar.client.ts`), `paymentConfirmationWorker` (`backend/src/jobs/payment-confirmation.job.ts`), and `ocr_engine` (`ai-service/app/ocr/paddle_ocr.py`).
- **Bounded Queries:** Legacy list endpoints cap results at `take: 200` (only `GET /api/audit` implements full `page`/`limit` pagination).
- **OCR Engine Compatibility:** Native `paddlepaddle` wheels are unavailable on Python 3.14; `UnifiedOcrEngine` falls back automatically to `rapidocr-onnxruntime`.
- **Health Check Scope:** `GET /api/health` checks PostgreSQL connectivity only; it does not probe `ai-service` or Stellar Horizon reachability.
- **No Shared Monorepo Workspace Package:** `frontend/` and `backend/` maintain independent `package.json`, lockfiles (`package-lock.json` vs `pnpm-lock.yaml`), and duplicated DTO/money helper files.
- **Known Documentation Drift:** `docs/handover/KNOWN_LIMITATIONS.md` section 3 still states no React frontend exists in this repository, reflecting an earlier Milestone 8 snapshot before `frontend/` was added.

## Anti-Patterns

### Inconsistent Role-Enforcement Location
**What happens:** Most routes enforce roles via middleware (`requireWorkspace([WorkspaceRole.ADMIN, ...])`), while `backend/src/modules/approvals/approvals.routes.ts` (`POST /:id/approve`, `POST /:id/reject`) and `backend/src/modules/payments/payments.routes.ts` (`POST /:invoiceId/prepare`, `POST /:paymentId/submit`) mount `requireWorkspace()` with no role array and check roles inside the service layer (`ALLOWED_PAYMENT_ROLES` in `payments.service.ts`).
**Why it's wrong:** Route readers and security auditors can misread those endpoints as open to all workspace roles, and middleware-level rejection is bypassed for unauthorized requests.
**Do this instead:** Keep explicit `requireWorkspace([...roles])` on routes where feasible while retaining defense-in-depth checks inside services when audit logging of denied actions is needed. Document service-level checks directly in route definitions.

### Duplicated Hand-Maintained Types & Cross-Service Contract Drift
**What happens:** `frontend/src/types/api.ts` manually duplicates backend DTOs (requiring defensive fields like `name?: string; workspaceName?: string;` in `AuthWorkspaceSummary`), and `backend/src/services/ai/extraction.schemas.ts` duplicates `ai-service/app/schemas/extraction.py`.
**Why it's wrong:** Changes to backend response shapes or Python extraction fields can silently break runtime parsing without compile-time failure.
**Do this instead:** Generate or verify frontend types against `/api/docs.json` (`backend/src/docs/openapi.ts`), and maintain cross-contract tests verifying `FastApiAIProvider` against `ai-service` response/error schemas.

### Mixed Error Envelopes in `ai-service`
**What happens:** FastAPI `HTTPException` responses return `{ detail: { code, message } }`, whereas custom exception handlers (`DocumentProcessingError`, `ProviderError`) return `{ success: false, error: { code, message } }` (`ai-service/app/main.py:92-104`).
**Why it's wrong:** Callers must branch on both `errJson.error` and `errJson.detail` (`backend/src/services/ai/fastapi-ai.client.ts:55-64`).
**Do this instead:** Add a uniform `HTTPException` handler in `ai-service/app/main.py` emitting `{ success: false, error: ... }` for all error paths.

## Error Handling

**Strategy:** Typed exception hierarchy mapped centrally to uniform JSON envelopes with request IDs for correlation.

**Patterns:**
- **Backend:** Services throw `AppError` subclasses (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `UnprocessableEntityError`, `BadGatewayError`, `ServiceUnavailableError`, `GatewayTimeoutError` in `backend/src/utils/errors.ts`). `asyncHandler` forwards async rejections to `errorHandler` (`backend/src/middleware/error.middleware.ts`), which also normalizes `ZodError`, `MulterError`, Prisma `P2002`/`P2025`, and JSON parse errors.
- **AI Service:** Custom handlers for `DocumentProcessingError` and `ProviderError` plus FastAPI `HTTPException` with structured `{ code, message }` bodies.
- **Frontend:** `parseErrorResponse()` (`frontend/src/lib/api.ts:127-155`) converts HTTP and network failures into `ApiError` carrying `status`, `code`, `requestId`, and `details`, rendered consistently by `ErrorBanner` (`frontend/src/components/Feedback.tsx`).

## Cross-Cutting Concerns

**Logging:**
- Backend uses `pino` + `pino-http` (`backend/src/utils/logger.ts`, `backend/src/app.ts`) with propagated/generated `X-Request-Id` headers.
- AI service uses Python stdlib `logging` (`orbitops-ai-service`) logging `request_id`, `invoice_id`, `provider`, `extraction_method`, `page_count`, `latency_ms`, and `warning_count` without logging raw document contents.

**Validation:**
- Backend validates env vars (`backend/src/config/env.ts`), route params/queries/bodies (`validateRequest` + module `*.schemas.ts`), uploaded file magic bytes (`local-storage.service.ts`), AI responses (`extraction.schemas.ts`), and signed XDR payloads (`transaction-verifier.ts`).
- AI service validates env vars (`config.py`), magic bytes + MIME + size + PDF page/pixel limits (`main.py`, `security.py`, `ocr/`), and Pydantic extraction outputs (`schemas/extraction.py`).
- Frontend performs lightweight UX validation (`frontend/src/lib/money.ts`, `frontend/src/lib/format.ts`) without duplicating authoritative backend policy enforcement.

**Authentication & Authorization:**
- User passwords hashed with Argon2id (`backend/src/utils/password.ts`) with a dummy hash verification on unknown emails (`backend/src/modules/auth/auth.service.ts:9-11`) to reduce timing side channels.
- Access tokens are HS256 JWTs signed with `issuer: 'orbitops-backend'` (`backend/src/utils/jwt.ts`).
- Workspace RBAC roles: `ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`.
- Internal service-to-service auth between `backend/` and `ai-service/` uses shared secret header `X-Internal-Service-Key` validated in constant time (`hmac.compare_digest`).

---

*Architecture analysis: 2026-12-22*
