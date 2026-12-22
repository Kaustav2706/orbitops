# OrbitOps — Known Limitations & Scope Boundaries

This document states honestly what is verified, what requires external credentials/UI, and what security or operational caveats apply at Milestone 8 handover.

---

## 1. Live Testnet USDC Settlement Verification — **VERIFIED (2/2 PASSED)**
- **Status (2026-12-22):** `tests/e2e/stellar-testnet.test.ts` executed live against `https://horizon-testnet.stellar.org` and Friendbot with **`2/2 passed`** (`33.71s`):
  1. Verified official Circle Testnet `USDC` asset presence (`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`), live Friendbot XLM funding, real `ChangeTrust` ledger settlement, and real Horizon rejection (`REJECTED`) of an unfunded `USDC` transfer.
  2. Executed a full non-custodial **`1.0000000 USDC`** transfer through OrbitOps (`POST /api/payments/:invoiceId/prepare` → signature → `submit` → Horizon `verify` → PostgreSQL **`CONFIRMED`**):
     - **Transaction Hash:** `baeaed67321ad1086d86bc927bfdc929409e6c06babe39b8a9f702b300172c95`
     - **Ledger:** `6383303`
     - **Source:** `GD7ABEHUDKPB4DZV2XKX7JOT2U5AM7GP2JG6PTJ5FC4ORDVJTBQT3ISC` (funded with `50.0000000` Circle Testnet `USDC` via live Stellar Testnet XLM/USDC pool swap, tx `a1668ee7798f6e30fe6248bbfb43654f9f26567cb15180b0a03ea526ae27f444`)
     - **Destination:** `GBPCTX56AL4VEZFKL5RPZ4TB3CCT5D5HCYMFH4CHRF2IFK4GTPJPD2ZG`
     - **Explorer:** https://stellar.expert/explorer/testnet/tx/baeaed67321ad1086d86bc927bfdc929409e6c06babe39b8a9f702b300172c95
- **Faucet Note:** As of 2026-12-22, `https://faucet.circle.com/` did not list Stellar Testnet in its network selector; Testnet `USDC` can be obtained by swapping free Friendbot XLM via the live Stellar Testnet XLM/USDC liquidity pool (`pathPaymentStrictReceive`).

## 2. Stellar Network Locked to Testnet Only
- `STELLAR_NETWORK` (`testnet`) and `STELLAR_NETWORK_PASSPHRASE` (`Test SDF Network ; September 2015`) are hard-restricted by Zod startup validation in `backend/src/config/env.ts`. Production Mainnet payments must NOT be enabled without separate key/trustline/monitoring/compliance sign-off.

## 3. Frontend & Browser Wallet UI Status
- A React + Vite frontend exists in `frontend/` (merged in commit `3a01033`) and was aligned to backend & Freighter contracts in Phase 09 (`.planning/phases/09-system-integration/SPEC.md`).
- **Live Browser Verification (2026-12-22):** Chrome E2E verified **Varial Wallet** (rebranded Freighter) detection, Testnet passphrase validation (`Testnet Ready`), and the `Prepare Unsigned Stellar XDR` modal + live Horizon account/trustline pre-flight check (`INT-08` gate).
- **Remaining Limitation:** Live extension **popup signing** in Varial Wallet was not completed due to an upstream Varial Testnet UI cache bug (`Activate your wallet` / `INSUFFICIENT FUNDS FOR FEE` despite `10,000 XLM` confirmed on Horizon). `frontend/` also lacks automated unit/component/E2E test tooling (Vitest/Playwright/ESLint), and `@stellar/freighter-api@3.1.0` should be migrated to `@stellar/varial-sdk`.

## 4. Storage, Rate Limiting & Worker Scaling
- **Local File Storage (`STORAGE_DRIVER=local`):** Private invoice PDFs/images are saved on local disk under `UPLOAD_DIR`. Multi-instance horizontal scaling would require migrating to an S3-compatible private object store (`StorageDriver` abstraction).
- **In-Memory Rate Limiting:** `express-rate-limit` uses default in-memory counters per process. Behind multi-replica load balancers, configure a shared store (e.g. Redis) if strict cluster-wide rate limits are required.
- **In-Process Confirmation Worker:** `PaymentConfirmationWorker` uses an in-process timer (`STELLAR_CONFIRMATION_WORKER_ENABLED=true`) and tracks retry attempts in memory with an active-set cleanup guard. If running multiple backend replicas simultaneously, run the worker on a single dedicated replica to avoid duplicate polling.
- **Bounded List Endpoints:** Unpaginated legacy list endpoints (`/api/vendors`, `/api/invoices`, `/api/approvals/*`, `/api/payments`, `/api/workspaces`) enforce a `take: 200` cap to prevent unbounded memory growth (`GET /api/audit` supports full cursor-safe `page`/`limit` pagination).

## 5. Python OCR & Upstream Package Advisories
- **Python 3.14 OCR Fallback:** Native `paddlepaddle` wheels are unavailable for Python 3.14, so `ai-service` automatically falls back to `rapidocr-onnxruntime` (PaddleOCR PP-OCR ONNX models) unless `PaddleOCR` is installed on Python <= 3.12.
- **`pnpm audit --prod` Advisories:** Dependency audit reported 9 upstream `high` advisories across 4 transitive/major-pinned packages (`toml <=5.0.0` via `@stellar/stellar-sdk@13.3.0`, `effect <=3.22.0` via `prisma@6.19.3`, `zod@3.25.76 <4.6.6`, and `deepmerge-ts <8.0.0`), with OrbitOps avoiding untrusted TOML parsing and enforcing strict `1mb`/bounded schemas. Upgrade when upstream major versions (`zod@4`, `prisma@7`, `@stellar/stellar-sdk@14+`) are intentionally adopted.
