# OrbitOps Backend

Backend API for **OrbitOps**, an AI-assisted business procurement and Stellar USDC payment automation platform built for **Stellar Hacks: Full Orbit 2026**.

> **Security Principle:** AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.

---

## Current Implementation Status

- **Implemented (Milestone 1 — Backend Foundation):**
  - Strict TypeScript configuration (`tsconfig.json`, `tsconfig.build.json`)
  - ESLint + Prettier + Vitest + Supertest tooling
  - Zod-validated environment configuration (`src/config/env.ts`)
  - PostgreSQL + Prisma schema covering core domain models (`prisma/schema.prisma`)
  - Exact `BigInt` asset base-unit monetary utilities (`src/utils/money.ts`)
  - Structured Pino logging (`src/utils/logger.ts`) and centralized error handling (`src/middleware/error.middleware.ts`)
  - Express app shell (`src/app.ts`) with Helmet, CORS, rate limiting, and `GET /api/health`
- **Implemented (Milestone 2 — Authentication & Workspace):**
  - User registration & login (`POST /api/auth/register`, `POST /api/auth/login`) with Argon2id password hashing and rate limiting
  - JWT access-token authentication (`src/utils/jwt.ts`, `src/middleware/auth.middleware.ts`) and `GET /api/auth/me`
  - Workspace creation and membership management (`/api/workspaces/*`) with roles (`ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`)
  - Server-side RBAC & cross-workspace isolation middleware (`src/middleware/role.middleware.ts`)
  - Strict Zod request validation middleware (`src/middleware/validate.middleware.ts`)
- **Implemented (Milestone 3 — Vendor & Invoice Management):**
  - Vendor CRUD (`/api/vendors/*`) with Stellar `StrKey` public key validation and `ADMIN`-restricted approval status
  - Invoice CRUD (`/api/invoices/*`) with exact `BigInt` asset base-unit arithmetic and cross-workspace vendor isolation
  - Private local document upload & download (`POST /api/invoices/:id/upload`, `GET /api/invoices/:id/document`) with magic-byte signature verification, randomized UUID filenames, and path-traversal guards
  - Workspace-scoped deterministic SHA-256 `invoiceFingerprint` duplicate detection backed by database unique constraint
- **Implemented (Milestone 4 — AI Extraction & Python FastAPI AI/OCR Service):**
  - Separate stateless Python FastAPI microservice (`../ai-service`) using PyMuPDF, OpenCV preprocessing, OCR (`PaddleOCR` / `RapidOCR` ONNX fallback on Python 3.14), Pydantic v2 exact decimal string validation, and LLM provider adapters (`mock`, `openai`, `gemini`)
  - Authenticated internal communication (`X-Internal-Service-Key` with constant-time comparison), bounded file/page/pixel limits, and prompt-injection detection
  - Node.js AI client (`src/services/ai/*`) with timeout/failure isolation, Zod revalidation, idempotent extraction (`Idempotency-Key` & `documentSha256`), and traceable `FAILED` extraction history (`POST /api/invoices/:id/extract`, `GET /api/invoices/:id/extractions`)
- **Implemented (Milestone 5 — Policy Engine & Human Approval Workflow):**
  - Workspace-configurable `WorkspacePolicy` (`/api/policies`) restricted to `ADMIN` for mutations, with versioned snapshots and restrictive defaults (`maxSinglePaymentLimit=0`, `allowSelfApproval=false`, `requireApprovedVendor=true`, `minApprovers=1`)
  - Deterministic policy engine (`src/modules/policies/policy-evaluator.ts`) evaluating vendor eligibility, duplicate checks, extraction warnings, and `BigInt` asset base-unit spending limits (`ALLOWED` | `BLOCKED` | `NEEDS_APPROVAL`)
  - Invoice state machine enforcement (`src/modules/invoices/invoice-state-machine.ts`) preventing direct edits or transitions to `APPROVED` outside the approval workflow
  - Concurrency-safe approval workflow (`/api/approvals/*`, `POST /api/invoices/:id/evaluate`, `POST /api/invoices/:id/submit`) supporting multi-approver thresholds, self-approval blocking, stale-policy invalidation, and append-only `AuditEvent` logging
- **Implemented (Milestone 6 — Stellar Blockchain & USDC Payment Integration):**
  - Exclusive Stellar Testnet enforcement (`src/config/stellar.config.ts`) validating network passphrase, Horizon URL, Soroban RPC URL, official Testnet `USDC` asset & issuer, fee bounds, tx timeout, and confirmation worker settings
  - Horizon Testnet gateway (`src/modules/stellar/stellar.client.ts`), unsigned USDC payment XDR builder (`src/modules/stellar/transaction-builder.ts`), and strict anti-tamper + Ed25519 signature/threshold verifier (`src/modules/stellar/transaction-verifier.ts`)
  - Non-custodial payment service (`src/modules/payments/payments.service.ts`) and strict payment state machine (`PREPARATION_PENDING` → `AWAITING_SIGNATURE` → `SIGNED` → `SUBMISSION_PENDING` → `SUBMITTED` → `CONFIRMED` | `FAILED` | `EXPIRED`)
  - Concurrency-safe preparation (`Idempotency-Key` + `SELECT ... FOR UPDATE`), anti-tamper signed XDR submission, live Horizon ledger verification, and background reconciliation worker (`src/jobs/payment-confirmation.job.ts`)
  - Live Stellar Testnet verification (`tests/e2e/stellar-testnet.test.ts`), PostgreSQL payment security & concurrency tests (`tests/integration/payments-security.test.ts`), and Stellar unit tests (`tests/unit/stellar-payments.test.ts`)
- **Implemented (Milestone 7 — Audit Logs, Payment Receipts & Financial Traceability):**
  - Append-only workspace audit log API (`GET /api/audit`) with strict Zod query filtering (`action`, `entityType`, `entityId`, `actorId`, `from`, `to`), deterministic pagination (`order`, `page`, `limit`), composite PostgreSQL indexes, and RBAC restricted to `ADMIN` and `APPROVER`
  - Persistent `PaymentReceipt` model & concurrent-safe receipt generator (`GET /api/payments/:paymentId/receipt`) backed solely by verified PostgreSQL payment records and Stellar ledger confirmation (never fabricates hashes or confirmation timestamps)
  - Binary PDF payment receipt downloads (`GET /api/payments/:paymentId/receipt/download`) generated safely via `pdfkit` with prominent verification status banners and `nosniff` headers
  - End-to-end invoice traceability (`GET /api/invoices/:id/history`) linking Invoice → Extraction → PolicyEvaluation → ApprovalRequest → ApprovalDecision → Payment → PaymentReceipt → AuditEvents
- **Implemented (Milestone 8 — Hardening, OpenAPI/Swagger & Handover Package):**
  - OpenAPI 3.1.0 specification (`src/docs/openapi.ts`) & Swagger UI mounted at `GET /api/docs` + `GET /api/docs.json` covering all M1–M7 routes without exposing secrets
  - Reliability & security hardening: `X-Request-Id` response correlation, expanded Pino secret/XDR redaction, bounded `take: 200` list queries, HTTP keep-alive/request timeouts, forced graceful-shutdown guard, and memory-bounded `PaymentConfirmationWorker`
  - Complete backend handover documentation suite under `../docs/handover/` (`BACKEND_ARCHITECTURE.md`, `API_INTEGRATION_GUIDE.md`, `STELLAR_INTEGRATION_CONTRACT.md`, `DATABASE_SCHEMA_GUIDE.md`, `ENVIRONMENT_SETUP.md`, `RUNBOOK.md`, `KNOWN_LIMITATIONS.md`)
  - Automated OpenAPI/hardening regression suite (`tests/integration/openapi-hardening.test.ts`)

---

## Documentation & Handover Package

- **Swagger UI (Interactive):** `GET /api/docs` (with OpenAPI 3.1 JSON at `GET /api/docs.json` / `GET /api/docs/openapi.json`)
- **Team Handover Docs:** [`../docs/handover/`](../docs/handover/) (`BACKEND_ARCHITECTURE.md`, `API_INTEGRATION_GUIDE.md`, `STELLAR_INTEGRATION_CONTRACT.md`, `DATABASE_SCHEMA_GUIDE.md`, `ENVIRONMENT_SETUP.md`, `RUNBOOK.md`, `KNOWN_LIMITATIONS.md`)

---

## Prerequisites

- **Node.js** >= 22 (verified on Node.js 24)
- **pnpm** via Corepack (`corepack enable`)
- **PostgreSQL** >= 16 (running locally on port 5432 or accessible via `DATABASE_URL`)

---

## Installation & Setup

1. Activate `pnpm` via Corepack (if not already active):
   ```bash
   corepack enable
   ```
2. Install dependencies from `backend/`:
   ```bash
   pnpm install
   ```
3. Configure local environment variables:
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL` and `JWT_SECRET` in `backend/.env`. Never commit `.env` or real credentials.

---

## Database & Prisma Commands

```bash
# Validate schema
pnpm prisma:validate

# Generate Prisma Client
pnpm prisma:generate

# Run migrations in development
pnpm prisma:migrate

# Deploy migrations in CI/production
pnpm prisma:migrate:deploy
```

---

## Running & Verifying

```bash
# Development server (hot reload)
pnpm dev

# Typecheck
pnpm typecheck

# Lint & format check
pnpm lint
pnpm format:check

# Build production bundle
pnpm build

# Run test suite (unit + PostgreSQL integration)
pnpm test

# Run live Stellar Testnet E2E test (requires network access)
pnpm test:testnet
```

---

## Stellar Testnet Setup, Wallet & USDC Trustline Guide

Verified against official Stellar documentation (`developers.stellar.org`):

- **Network:** `testnet`
- **Network Passphrase:** `Test SDF Network ; September 2015`
- **Stellar RPC URL:** `https://soroban-testnet.stellar.org`
- **Horizon URL:** `https://horizon-testnet.stellar.org`
- **Testnet USDC Asset Code:** `USDC`
- **Testnet USDC Issuer:** `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- **Testnet USDC SAC ID:** `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`

### Non-Custodial Wallet Integration (Freighter / Stellar Wallets Kit)

OrbitOps backend is strictly **non-custodial**: it never accepts, stores, or logs wallet seed phrases or secret keys, and never signs payment transactions server-side. No frontend app lives in this workspace yet; when integrating the React frontend (e.g., Freighter via `@creit.tech/stellar-wallets-kit` or `@stellar/freighter-api`):

1. Connect wallet and verify network equals `TESTNET` (`Test SDF Network ; September 2015`).
2. Pass the connected `sourceWallet` public key to `POST /api/payments/:invoiceId/prepare` with an `Idempotency-Key`.
3. Pass the returned `unsignedXdr` to Freighter `signTransaction(unsignedXdr, { networkPassphrase: 'Test SDF Network ; September 2015', address: sourceWallet })`.
4. Submit the resulting signed XDR to `POST /api/payments/:paymentId/submit`.
5. Poll `GET /api/payments/:id/verify` (or rely on `PaymentConfirmationWorker`) to confirm ledger settlement.

### Funding Testnet Accounts & Adding a USDC Trustline

1. **Fund XLM for fees & reserves** using official Stellar Testnet Friendbot (`https://friendbot.stellar.org?addr=<PUBLIC_KEY>` or Stellar Laboratory).
2. **Establish a USDC trustline** from both payer and vendor wallets (signing a `ChangeTrust` operation for `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` in Freighter or Stellar Laboratory). OrbitOps never auto-creates trustlines or moves funds without explicit wallet signatures.
3. **Obtain Testnet USDC** from Circle's official Stellar Testnet USDC faucet (Friendbot only funds XLM).
4. **Optional full live USDC E2E test:** Set `STELLAR_TESTNET_SOURCE_SECRET=<TESTNET_SECRET_WITH_USDC>` temporarily in local environment and run `pnpm test:testnet`. Never commit secret keys.

### Environment Variables (`.env.example`)

See `.env.example` for required settings (`DATABASE_URL`, `JWT_SECRET`, `STELLAR_*`, `AI_*`, `STORAGE_DRIVER`, `UPLOAD_DIR`, `MAX_UPLOAD_MB`). Notice `STELLAR_MAX_FEE_BASE_UNITS` and all monetary quantities use 7-decimal asset base units (never `"stroops"` for USDC).

---

## Endpoints (Implemented through Milestone 8)

### System & Documentation

- `GET /api/health` — Checks service availability and PostgreSQL connectivity (`SELECT 1`). Returns `200 OK` (`status: "ok"`) or `503 Service Unavailable` (`status: "degraded"`).
- `GET /api/docs` — Interactive Swagger UI for the OrbitOps Backend API.
- `GET /api/docs.json` — Raw OpenAPI 3.1.0 specification JSON (`GET /api/docs/openapi.json` alias also served).

### Authentication

- `POST /api/auth/register` — Registers a user (Argon2id hash), creates a default workspace (`ADMIN`), and returns a JWT access token.
- `POST /api/auth/login` — Authenticates credentials and returns a JWT access token + workspace memberships.
- `GET /api/auth/me` — Returns authenticated user profile and current workspace memberships (requires `Authorization: Bearer <token>`).

### Workspaces & Memberships

- `GET /api/workspaces` — Lists workspaces for the authenticated user.
- `POST /api/workspaces` — Creates a new workspace and assigns creator as `ADMIN`.
- `GET /api/workspaces/:workspaceId` — Returns workspace details and policy summary (workspace members).
- `GET /api/workspaces/:workspaceId/members` — Lists workspace members (workspace members).
- `POST /api/workspaces/:workspaceId/members` — Adds an existing user by email with role `ADMIN | REQUESTER | APPROVER | VIEWER` (`ADMIN` only).
- `PATCH /api/workspaces/:workspaceId/members/:memberId` — Updates member role (`ADMIN` only; prevents demoting last `ADMIN`).
- `DELETE /api/workspaces/:workspaceId/members/:memberId` — Removes workspace member (`ADMIN` only; prevents removing last `ADMIN`).

### Vendors (requires `Authorization: Bearer <token>` and `x-workspace-id: <uuid>`)

- `GET /api/vendors` — Lists workspace vendors (supports `?isApproved=true|false&search=...`).
- `POST /api/vendors` — Creates a vendor (`ADMIN`, `REQUESTER`); validates Stellar `StrKey` public key; starts unapproved (`isApproved: false`).
- `GET /api/vendors/:id` — Retrieves a workspace vendor.
- `PATCH /api/vendors/:id` — Updates vendor details (`ADMIN`, `REQUESTER`); `isApproved` and `walletAddress` changes restricted to `ADMIN`.
- `DELETE /api/vendors/:id` — Deletes an unused vendor (`ADMIN` only).

### Invoices & Documents (requires `Authorization: Bearer <token>` and `x-workspace-id: <uuid>`)

- `GET /api/invoices` — Lists workspace invoices (supports `?status=...&vendorId=...`).
- `POST /api/invoices` — Creates a manual invoice in `DRAFT` status using exact decimal strings (`<= 7` decimals) and workspace-scoped duplicate fingerprint checks.
- `GET /api/invoices/:id` — Retrieves a workspace invoice.
- `PATCH /api/invoices/:id` — Updates editable invoice fields (`DRAFT`, `EXTRACTED`, `NEEDS_CORRECTION`, `BLOCKED`) and recomputes duplicate fingerprint.
- `DELETE /api/invoices/:id` — Deletes a `DRAFT`, `NEEDS_CORRECTION`, or `REJECTED` invoice (`ADMIN` or creator).
- `POST /api/invoices/:id/upload` — Uploads a private PDF, PNG, JPEG, or WEBP document (`multipart/form-data` field `file`), validating size, MIME, extension, and magic-byte signature.
- `GET /api/invoices/:id/document` — Streams the private invoice document to authorized workspace members (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`).
- `POST /api/invoices/:id/extract` — Runs AI/OCR extraction (`ADMIN`, `REQUESTER`) via configured `AI_DRIVER` (`mock` or `fastapi`), supports `Idempotency-Key` / `force`, validates extracted decimals & `StrKey` wallets, flags prompt injection/low confidence as `NEEDS_CORRECTION`, and records traceable `FAILED` extraction rows on upstream failures without mutating original invoice data.
- `GET /api/invoices/:id/extractions` — Lists extraction attempts (`SUCCEEDED`, `NEEDS_CORRECTION`, `FAILED`) for a workspace invoice.
- `POST /api/invoices/:id/evaluate` — Runs deterministic policy evaluation against the current workspace policy and persists a versioned `PolicyEvaluation` snapshot (`ADMIN`, `REQUESTER`, `APPROVER`).
- `GET /api/invoices/:id/evaluation` — Retrieves the latest `PolicyEvaluation` and staleness flag (`isStale`).
- `POST /api/invoices/:id/submit` — Submits an evaluated invoice for human approval (`ADMIN`, `REQUESTER`), transitioning to `PENDING_APPROVAL`.
- `GET /api/invoices/:id/history` — Returns end-to-end financial traceability for a workspace invoice (`vendor`, `extractions`, `policyEvaluations`, `approvalRequests` + `decisions`, `payments` + `receipt`, chronological `auditEvents`, and `traceabilityChain`).

### Policies (requires `Authorization: Bearer <token>` and `x-workspace-id: <uuid>`)

- `GET /api/policies` — Retrieves the current workspace policy.
- `PUT /api/policies` / `PATCH /api/policies` — Updates workspace spending limits, approval thresholds, vendor/extraction requirements, `minApprovers`, and `allowSelfApproval` (`ADMIN` only; increments `version` and records audit event).

### Approvals (requires `Authorization: Bearer <token>` and `x-workspace-id: <uuid>`)

- `GET /api/approvals/pending` — Lists pending approval requests in the workspace.
- `GET /api/approvals/history` — Lists approval history (supports `?invoiceId=...&status=...`).
- `GET /api/approvals/:id` — Retrieves an approval request and its recorded approver decisions.
- `POST /api/approvals/:id/approve` — Approves an invoice (`ADMIN`, `APPROVER` only; enforces no-self-approval, stale-policy invalidation, duplicate-vote prevention, and optimistic concurrency checks).
- `POST /api/approvals/:id/reject` — Rejects an invoice with mandatory `reason` (`ADMIN`, `APPROVER` only; transitions invoice to terminal `REJECTED` state).

### Stellar & Payments (requires `Authorization: Bearer <token>` and `x-workspace-id: <uuid>`)

- `GET /api/stellar/config` — Returns validated Stellar Testnet configuration, USDC asset/issuer metadata, fee bounds, and tx timeout.
- `POST /api/stellar/accounts/check` — Checks live Stellar Testnet account existence, XLM fee/reserve availability, and USDC trustline authorization/balance (`ADMIN`, `APPROVER`, `REQUESTER`).
- `POST /api/payments/:invoiceId/prepare` — Validates `APPROVED` invoice, approved vendor, unchanged destination wallet, fresh policy evaluation, live Testnet source/destination trustlines & balances, and returns an unsigned Testnet `USDC` payment XDR (`ADMIN`, `APPROVER`, `REQUESTER`; idempotent via `Idempotency-Key` header/body).
- `POST /api/payments/:paymentId/submit` — Parses and verifies signed XDR against the persisted payment intent (network, source, destination, single USDC payment op, exact amount, time bounds, max fee bound, and Ed25519 signature/threshold check), submits to Stellar Testnet Horizon, and updates status to `SUBMITTED` or `FAILED` (`ADMIN`, `APPROVER` only). Handles ambiguous timeouts without creating duplicate payments.
- `GET /api/payments` — Lists workspace payments (supports `?status=...&invoiceId=...`).
- `GET /api/payments/:id` — Retrieves a single workspace payment.
- `GET /api/payments/:id/verify` — Queries live Stellar Testnet Horizon for `transactionHash`, validates ledger ops/amount/asset/source/destination, and promotes verified settlements to `CONFIRMED` (plus `Invoice -> CONFIRMED`) or marks failed ledger outcomes `FAILED`.
- `GET /api/payments/:paymentId/receipt` — Retrieves or idempotently persists a workspace-isolated `PaymentReceipt` backed by actual PostgreSQL and Stellar ledger data (reflecting `PENDING`, `SUBMITTED`, `CONFIRMED`, `FAILED`, `EXPIRED`, or `RECONCILIATION_REQUIRED`).
- `GET /api/payments/:paymentId/receipt/download` — Generates and streams a private `application/pdf` payment receipt (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`) with clear unconfirmed/failed/confirmed status banners.
- **Freighter Wallet Contract:** See [`../.planning/FREIGHTER-INTEGRATION-CONTRACT.md`](../.planning/FREIGHTER-INTEGRATION-CONTRACT.md) for the complete `@stellar/freighter-api` client integration specification, Testnet verification checks, and error-handling matrix.

### Audit Trail (requires `Authorization: Bearer <token>` and `x-workspace-id: <uuid>`)

- `GET /api/audit` — Workspace-scoped, append-only audit query restricted to `ADMIN` and `APPROVER` (`403 INSUFFICIENT_ROLE` for `REQUESTER` and `VIEWER`), supporting `?action=...&entityType=...&entityId=...&actorId=...&from=...&to=...&page=1&limit=25&order=desc`. No update or delete endpoints exist.

### Payment Lifecycle & Security Assumptions

- **State Machine:** `PREPARATION_PENDING` → `AWAITING_SIGNATURE` → `SIGNED` → `SUBMISSION_PENDING` → `SUBMITTED` → `CONFIRMED` | `FAILED` | `EXPIRED`. Only `GET /api/payments/:id/verify` or `PaymentConfirmationWorker` may mark `CONFIRMED` based on verified Testnet ledger settlement.
- **Anti-Tamper Verification:** Signed XDRs are rejected if network passphrase, sequence number, source account, destination wallet, asset code/issuer, amount, memo, time bounds, fee bound, or operation count differ from the prepared intent, or if valid authorized signatures are absent.

### Troubleshooting Stellar Testnet Payments

- **`SOURCE_ACCOUNT_NOT_FOUND` / `DESTINATION_ACCOUNT_NOT_FOUND`:** Fund the account with XLM via Testnet Friendbot first.
- **`DESTINATION_TRUSTLINE_MISSING` / `DESTINATION_TRUSTLINE_UNAUTHORIZED`:** The vendor wallet must submit a `ChangeTrust` operation for `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`.
- **`INSUFFICIENT_USDC_BALANCE` / `INSUFFICIENT_XLM_FOR_FEES`:** Ensure payer holds enough Circle Testnet USDC plus XLM above base reserves + transaction fee.
- **`PAYMENT_EXPIRED` / `TIME_BOUNDS_EXPIRED`:** Prepared XDR exceeded `STELLAR_TX_TIMEOUT_SECONDS` (default 180s); prepare a fresh payment intent once the previous one expires.
