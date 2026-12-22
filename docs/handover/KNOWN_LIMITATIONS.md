# OrbitOps — Known Limitations & Scope Boundaries

This document states honestly what is verified, what requires external credentials/UI, and what security or operational caveats apply at Milestone 8 handover.

---

## 1. Live Testnet USDC Settlement Verification
- **Status:** `tests/e2e/stellar-testnet.test.ts` executed live against `https://horizon-testnet.stellar.org` and Friendbot (`1 passed | 1 skipped`), verifying live Circle Testnet `USDC` asset presence (`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`), live Friendbot XLM funding, real `ChangeTrust` ledger settlement, and real Horizon rejection (`REJECTED`) of an unfunded `USDC` transfer.
- **Limitation:** The second E2E test in `tests/e2e/stellar-testnet.test.ts` (executing a real `USDC` payment through `POST /api/payments/:invoiceId/prepare` → external signature → `submit` → `verify` → PostgreSQL `CONFIRMED`) was skipped because Testnet Friendbot mints only XLM and no `STELLAR_TESTNET_SOURCE_SECRET` funded via `https://faucet.circle.com/` was provided in the environment. Full database + PostgreSQL + Horizon settlement logic IS verified with deterministic `StellarGateway` mocks (`tests/integration/payments-security.test.ts` and `tests/integration/audit-receipts.test.ts`).

## 2. Stellar Network Locked to Testnet Only
- `STELLAR_NETWORK` (`testnet`) and `STELLAR_NETWORK_PASSPHRASE` (`Test SDF Network ; September 2015`) are hard-restricted by Zod startup validation in `backend/src/config/env.ts`. Production Mainnet payments must NOT be enabled without separate key/trustline/monitoring/compliance sign-off.

## 3. Frontend & Browser Wallet UI Status
- A React + Vite frontend exists in `frontend/` (merged in commit `3a01033`) and was aligned to backend & Freighter contracts in Phase 09 (`.planning/phases/09-system-integration/SPEC.md`).
- **Remaining Limitation:** Freighter (`@stellar/freighter-api`) browser extension signing flows have not yet been exercised end-to-end inside a live Chromium extension runtime. `frontend/` also lacks automated unit/component/E2E test tooling (Vitest/Playwright/ESLint).

## 4. Storage, Rate Limiting & Worker Scaling
- **Local File Storage (`STORAGE_DRIVER=local`):** Private invoice PDFs/images are saved on local disk under `UPLOAD_DIR`. Multi-instance horizontal scaling would require migrating to an S3-compatible private object store (`StorageDriver` abstraction).
- **In-Memory Rate Limiting:** `express-rate-limit` uses default in-memory counters per process. Behind multi-replica load balancers, configure a shared store (e.g. Redis) if strict cluster-wide rate limits are required.
- **In-Process Confirmation Worker:** `PaymentConfirmationWorker` uses an in-process timer (`STELLAR_CONFIRMATION_WORKER_ENABLED=true`) and tracks retry attempts in memory with an active-set cleanup guard. If running multiple backend replicas simultaneously, run the worker on a single dedicated replica to avoid duplicate polling.
- **Bounded List Endpoints:** Unpaginated legacy list endpoints (`/api/vendors`, `/api/invoices`, `/api/approvals/*`, `/api/payments`, `/api/workspaces`) enforce a `take: 200` cap to prevent unbounded memory growth (`GET /api/audit` supports full cursor-safe `page`/`limit` pagination).

## 5. Python OCR & Upstream Package Advisories
- **Python 3.14 OCR Fallback:** Native `paddlepaddle` wheels are unavailable for Python 3.14, so `ai-service` automatically falls back to `rapidocr-onnxruntime` (PaddleOCR PP-OCR ONNX models) unless `PaddleOCR` is installed on Python <= 3.12.
- **`pnpm audit --prod` Advisories:** Dependency audit reported 9 upstream `high` advisories across 4 transitive/major-pinned packages (`toml <=5.0.0` via `@stellar/stellar-sdk@13.3.0`, `effect <=3.22.0` via `prisma@6.19.3`, `zod@3.25.76 <4.6.6`, and `deepmerge-ts <8.0.0`), with OrbitOps avoiding untrusted TOML parsing and enforcing strict `1mb`/bounded schemas. Upgrade when upstream major versions (`zod@4`, `prisma@7`, `@stellar/stellar-sdk@14+`) are intentionally adopted.
