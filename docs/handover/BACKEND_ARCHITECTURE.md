# OrbitOps — Backend Architecture

## 1. System Overview & Two-Runtime Split
OrbitOps separates transactional business logic from stateless document/OCR/LLM processing across two isolated services:

```text
[React Frontend / Browser + Freighter Wallet]
   │  HTTPS / REST JSON (+ Bearer JWT, x-workspace-id)
   ▼
[backend/ — Node.js + Express + TypeScript (Strict) + Prisma + PostgreSQL 18]
   ├── Auth, Workspaces, RBAC (ADMIN / REQUESTER / APPROVER / VIEWER)
   ├── Vendors, Invoices, SHA-256 Duplicate Fingerprinting, Private Local Storage
   ├── Deterministic Policy Engine (BigInt 7-decimal asset base units)
   ├── Concurrency-Safe Approval Queue (No self-approval, Stale-policy guard)
   ├── Stellar Testnet Gateway (Horizon Testnet), XDR Builder & Anti-Tamper Verifier
   ├── Payment Receipts (PostgreSQL + pdfkit PDF) & Append-Only Audit Log
   ├── Background Confirmation Worker (PaymentConfirmationWorker)
   └── Swagger UI (/api/docs) & OpenAPI 3.1 Spec (/api/docs.json)
   │
   ├──► Internal HTTP (`X-Internal-Service-Key`, loopback 127.0.0.1) ──► [ai-service/ — Python FastAPI]
   │                                                                      ├── PyMuPDF + OpenCV + RapidOCR/PaddleOCR
   │                                                                      ├── Pydantic v2 exact decimal strings
   │                                                                      └── Zero PostgreSQL / Zero Stellar keys
   │
   └──► HTTPS (Horizon Testnet) ──► [Stellar Testnet (`Test SDF Network ; September 2015`)]
```

## 2. Core Security Thesis
> **AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.**

- **`ai-service/`** has zero database credentials, zero Prisma access, and zero Stellar signing capability. Every extracted value is re-validated in Node.js (Zod + `StrKey` + `BigInt` asset base units) and cannot approve vendors, override policies, or trigger payments.
- **PostgreSQL + Backend** is the single authority for authentication (Argon2id + HS256 JWT), workspace tenancy, RBAC, policy decisions, approvals, and state transitions.
- **Connected User Wallet (e.g. Freighter)** is the sole holder of payer private keys; OrbitOps is strictly non-custodial.

## 3. Directory Structure (`backend/src`)
- `config/`: `env.ts` (Zod env validation), `database.ts` (Prisma singleton & health check), `stellar.config.ts` (Testnet-only config).
- `middleware/`: `auth.middleware.ts`, `role.middleware.ts` (`requireWorkspace`), `validate.middleware.ts`, `error.middleware.ts`, `rate-limit.middleware.ts`, `upload.middleware.ts`.
- `modules/`: Domain slices (`auth`, `workspaces`, `policies`, `vendors`, `invoices`, `approvals`, `stellar`, `payments`, `receipts`, `audit`, `health`).
- `services/`: `ai/` (provider abstraction + FastAPI/mock clients), `storage/` (private local upload manager).
- `jobs/`: `payment-confirmation.job.ts` (bounded-retry polling worker).
- `docs/`: `openapi.ts`, `openapi.paths.ts`, `openapi.schemas.ts`.
- `utils/`: `money.ts` (`BigInt` 7-decimal asset base units), `stellar-address.ts`, `jwt.ts`, `password.ts`, `logger.ts`, `response.ts`, `errors.ts`.

## 4. Security Boundaries & Hardening
- **Transport & Headers:** `helmet()` enabled globally (CSP relaxed only on `/api/docs`), `x-powered-by` disabled, CORS locked to `FRONTEND_ORIGIN`, `X-Request-Id` propagated on all responses.
- **Rate Limiting:** `apiRateLimiter` (`300` req / 15m) on `/api`, `authRateLimiter` (`30` req / 15m) on `/api/auth/register` and `/api/auth/login`.
- **Log Redaction:** Pino redacts authorization headers, cookies, `x-internal-service-key`, passwords, secrets, tokens, private keys, and signed/unsigned XDR payloads.
- **Private Uploads:** Files stored in `UPLOAD_DIR` under randomized UUID keys with extension + MIME + magic-byte validation (`PDF`, `PNG`, `JPEG`, `WEBP`), served only via authenticated `GET /api/invoices/:id/document` with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
