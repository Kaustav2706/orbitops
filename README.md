# OrbitOps

**AI-assisted business procurement, deterministic spending policy enforcement, human approval workflows, and non-custodial USDC settlement on Stellar Testnet.**

Built for **Stellar Hacks: Full Orbit 2026**.

> **Security Thesis:** **AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.**  
> AI never independently approves vendors, authorizes invoices, or signs payments. Neither the frontend nor the backend ever requests, stores, transmits, or logs wallet secret keys or recovery phrases.

---

## Live On-Chain Verification Proof (Stellar Testnet)

OrbitOps has executed and independently verified a real Circle Testnet **`USDC`** invoice payment end-to-end through its PostgreSQL + Express + Horizon pipeline (`prepare` → `sign` → `submit` → Horizon `verify` → PostgreSQL **`CONFIRMED`**):

| Field | Value |
| --- | --- |
| **Network** | Stellar Testnet (`Test SDF Network ; September 2015`) |
| **Transaction Hash** | `baeaed67321ad1086d86bc927bfdc929409e6c06babe39b8a9f702b300172c95` |
| **Ledger** | `6383303` |
| **Amount & Asset** | `1.0000000 USDC` |
| **Issuer** | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
| **Source** | `GD7ABEHUDKPB4DZV2XKX7JOT2U5AM7GP2JG6PTJ5FC4ORDVJTBQT3ISC` |
| **Destination** | `GBPCTX56AL4VEZFKL5RPZ4TB3CCT5D5HCYMFH4CHRF2IFK4GTPJPD2ZG` |
| **Explorer Link** | [View on Stellar Expert Testnet](https://stellar.expert/explorer/testnet/tx/baeaed67321ad1086d86bc927bfdc929409e6c06babe39b8a9f702b300172c95) |

---

## Why OrbitOps?

Teams paying vendors on-chain face three failure modes: manual invoice entry errors and duplicates, weak spending governance around crypto treasuries, and custodial key risks from "AI agent" automation.

OrbitOps solves all three with strict separation of concerns:

1. **Private Document Intake & AI Extraction:** Upload PDF/PNG/JPEG/WEBP invoices privately (magic-byte verified, UUID-stored outside public routes). A stateless Python FastAPI microservice extracts structured fields with prompt-injection defenses and returns exact decimal strings.
2. **Deterministic Validation (`BigInt` Base Units):** Node.js re-validates every AI field with Zod, computes a SHA-256 `invoiceFingerprint` for duplicate blocking, and evaluates spending limits using exact `BigInt` asset base units (`1 unit = 10,000,000`) — never floating-point math.
3. **Human Governance & RBAC:** Multi-tenant workspaces enforce `ADMIN`, `APPROVER`, `REQUESTER`, and `VIEWER` roles with no-self-approval guards, multi-approver thresholds, stale-policy invalidation, and optimistic concurrency locks.
4. **Non-Custodial Stellar Settlement:** The backend builds an idempotent unsigned classic `USDC` payment XDR; the user signs locally inside their browser wallet (**Varial Wallet** / **Freighter**); the backend runs anti-tamper & Ed25519 signature/threshold verification before submitting to Horizon; and payment status only moves to `CONFIRMED` after independent ledger verification.
5. **Auditability & Receipts:** Every critical lifecycle action appends to a workspace-scoped `AuditEvent` log, culminating in a verifiable `PaymentReceipt` (JSON + downloadable PDF) and full invoice-to-settlement traceability (`GET /api/invoices/:id/history`).

---

## Architecture

```mermaid
flowchart LR
    U["User Browser<br/>React + Vite UI (:5173)"] -->|JWT + x-workspace-id| BE["Backend API<br/>Node.js + Express + TS (:4000)"]
    U <-->|"Non-custodial signTransaction()<br/>(No secrets leave wallet)"| W["Varial / Freighter<br/>Browser Wallet"]
    BE -->|Prisma ORM| DB[("PostgreSQL 18<br/>(Exact DECIMAL(18,7))")]
    BE -->|"Multipart + X-Internal-Service-Key<br/>(Loopback / Private)"| AI["AI / OCR Microservice<br/>FastAPI + PyMuPDF + OCR (:8000)"]
    AI -->|"Optional LLM Adapter<br/>(mock / openai / gemini)"| LLM["External LLM Provider"]
    BE <-->|"Pre-flight checks, submit XDR,<br/>independent ledger verification"| ST["Stellar Testnet<br/>Horizon API"]
```

### Key Security Boundaries
- **AI Service Isolation (`ai-service/`):** Zero database credentials, zero Prisma/PostgreSQL access, zero Stellar signing capability. Authenticated via constant-time `hmac.compare_digest` on `X-Internal-Service-Key`. Untrusted document text is wrapped in nonce-tagged delimiters with prompt-injection pattern detection.
- **Anti-Tamper XDR Verification (`backend/src/modules/stellar/transaction-verifier.ts`):** Decodes every submitted `signedXdr` and verifies exactly 1 `payment` operation, matching source, destination, `USDC` asset & issuer, exact `BigInt` base-unit amount, time bounds, and valid Ed25519 signatures against live Horizon signers/thresholds.
- **Testnet Lock:** `STELLAR_NETWORK=testnet` and passphrase `Test SDF Network ; September 2015` are strictly enforced at startup by Zod validation in `backend/src/config/env.ts` so Mainnet funds cannot be touched accidentally.
- **Auth & Secret Hygiene:** Argon2id password hashing (with timing-safe dummy hash on unknown emails), HS256 JWT with issuer pinning, Helmet headers, CORS `exposedHeaders` (`X-Request-Id`, `Content-Disposition`), rate limiting, and Pino redaction of tokens, secrets, and XDR payloads.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (`frontend/`)** | React 19, TypeScript, Vite 6, Tailwind CSS, TanStack Query v5, React Router v7, `@stellar/freighter-api` (compatible with Varial Wallet) |
| **Backend (`backend/`)** | Node.js 24 (`>=22`), TypeScript (strict), Express 4, PostgreSQL 18, Prisma 6, Zod, Argon2id, JWT, Multer, PDFKit, Pino, OpenAPI 3.1 / Swagger UI, `@stellar/stellar-sdk` 13 |
| **AI / OCR Service (`ai-service/`)** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, PyMuPDF (`fitz`), OpenCV, Pillow, `RapidOCR` ONNX (default) / optional `PaddleOCR`, `httpx` (`mock` / `openai` / `gemini` providers) |
| **Testing & Quality** | Vitest, Supertest, live Stellar Testnet E2E suite, `pytest`, ESLint, Prettier, TypeScript `tsc --noEmit` |

---

## Repository Structure

```text
orbitops/
├── frontend/                   # React + Vite web application (12 pages, demo & live modes)
│   └── src/
│       ├── context/            # AuthContext (session, workspace switching, global 401 handler)
│       ├── lib/                # API client, Freighter/Varial wallet guards, money & format utils
│       ├── pages/              # Dashboard, Intake, Review, Approvals, Vendors, Policies, Payments, Audit, Settings
│       └── types/              # Shared API DTO TypeScript contracts
├── backend/                    # Node.js + Express + Prisma API server (36 OpenAPI-documented paths)
│   ├── prisma/                 # Schema + 6 PostgreSQL migrations
│   ├── src/
│   │   ├── config/             # Zod env validation, Prisma singleton, Stellar Testnet config
│   │   ├── docs/               # OpenAPI 3.1.0 spec + Swagger UI (/api/docs)
│   │   ├── jobs/               # In-process PaymentConfirmationWorker (Horizon polling)
│   │   ├── middleware/         # Auth, RBAC, validation, rate limiting, error handling
│   │   ├── modules/            # auth, workspaces, policies, vendors, invoices, approvals, stellar, payments, receipts, audit, health
│   │   └── services/           # FastAPI AI client, mock AI provider, private local storage
│   └── tests/                  # 8 unit suites, 8 PostgreSQL integration suites, 1 live Testnet E2E suite
├── ai-service/                 # Stateless Python FastAPI PDF/OCR & LLM extraction microservice
│   ├── app/                    # main.py, security.py, ocr/, providers/
│   └── tests/                  # pytest extraction, precision, injection & timeout tests
├── docs/handover/              # 7-document backend & Stellar integration handover suite
└── .planning/                  # Architecture, roadmap, Freighter contract, codebase map, Phase 09 spec
```

---

## Verification Scorecard

Every check below was executed and observed against the current codebase (2026-12-22):

| Check | Scope | Result |
| --- | --- | --- |
| Backend static checks | `tsc --noEmit`, `eslint`, `tsc -p tsconfig.build.json` | **PASS** (exit `0`) |
| Backend unit + integration tests | `vitest run` against PostgreSQL 18 (`orbitops_test`, 6 migrations) | **16/16 files, 71/71 tests PASSED** |
| Live Stellar Testnet E2E | `vitest run --config vitest.testnet.config.ts` | **2/2 PASSED** (`1.0000000 USDC` confirmed in ledger `6383303`) |
| Frontend static checks | `tsc --noEmit`, `tsc -b && vite build` | **PASS** (exit `0`, clean production build) |
| AI service tests | `pytest ai-service/tests -v` | **5/5 PASSED** |
| Full 3-service live smoke | `:8000` + `:4000` + `:5173` + PostgreSQL 18 (`orbitops`) | **14/14 PASSED** (CORS, OpenAPI, auth, wallet search, PDF `Content-Disposition`, live `pymupdf` extraction, policy `policyStatus`, RBAC, `Idempotency-Key`, audit) |
| Live Chrome E2E + Varial Wallet | Interactive browser run (`recording_4.mp4`) | **PASS** (`0` console errors, `Testnet Ready`, live Horizon trustline pre-flight gate verified) |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js `>=22`** (tested on `v24.12.0`) and **pnpm `10.6.5`** (or via `npx pnpm@10.6.5`)
- **Python 3.11+**
- **PostgreSQL 16+** (tested on PostgreSQL 18 on port `5432`)
- Optional for browser signing: **[Varial Wallet](https://chromewebstore.google.com/detail/varial-wallet/ncfhahngehfgccommnifijhglflclbph)** (formerly Freighter, by Stellar Development Foundation) switched to **Test Net**

### 1. Configure Databases
Create two local PostgreSQL databases (e.g., `orbitops` and `orbitops_test`):
```sql
CREATE DATABASE orbitops;
CREATE DATABASE orbitops_test;
```

### 2. Configure Environment Files
Copy each `.env.example` to `.env` (all `.env` files are gitignored):
- `backend/.env` — set `DATABASE_URL`, a 32+ char `JWT_SECRET`, and a 32+ char `AI_SERVICE_SECRET`. Set `AI_DRIVER=fastapi` to route extraction through `ai-service/` (or `mock` for standalone backend runs).
- `ai-service/.env` — set `INTERNAL_SERVICE_SECRET` to the **exact same value** as `backend/.env`'s `AI_SERVICE_SECRET`. Set `AI_PROVIDER=mock` (or `openai` / `gemini` with `AI_API_KEY`).
- `frontend/.env` — defaults to `VITE_API_BASE_URL=http://localhost:4000` and `VITE_DEMO_MODE=false`. *(Set `VITE_DEMO_MODE=true` to explore the UI with in-memory demo data without running the backend.)*

### 3. Install & Start All 3 Services

**Terminal 1 — AI / OCR Service (`:8000`)**
```bash
cd ai-service
pip install -e ".[dev]"
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Backend API (`:4000`)**
```bash
cd backend
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm prisma:migrate:deploy
pnpm build
pnpm start
```
*(Use `pnpm dev` for watch mode.)*

**Terminal 3 — Frontend UI (`:5173`)**
```bash
cd frontend
npm ci
npm run dev
```

### 4. Open in Browser
- **App UI:** http://localhost:5173
- **Interactive Swagger UI (OpenAPI 3.1):** http://localhost:4000/api/docs
- **OpenAPI JSON Spec:** http://localhost:4000/api/docs.json
- **Backend Health Check:** http://localhost:4000/api/health
- **AI Service Health Check:** http://127.0.0.1:8000/health

---

## Running Tests

```bash
# Backend: typecheck, lint, build, and 71 unit + PostgreSQL integration tests
cd backend
pnpm typecheck && pnpm lint && pnpm build && pnpm test

# Backend: live Stellar Testnet E2E suite
# (Set STELLAR_TESTNET_SOURCE_SECRET in local backend/.env to run the funded USDC transfer test #2)
pnpm test:testnet

# Frontend: typecheck & production build
cd frontend
npm run typecheck && npm run build

# AI Service: pytest suite
cd ai-service
pytest -v
```

### Getting Testnet USDC for Live Payments
1. Fund any Stellar Testnet `G...` key with free Testnet XLM via Friendbot:  
   `https://friendbot.stellar.org/?addr=<YOUR_PUBLIC_KEY>`
2. Add a `USDC` trustline pointing to Circle's Testnet issuer:  
   `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
3. As of 2026-12-22, `https://faucet.circle.com/` did not list Stellar Testnet in its network selector. You can obtain Testnet `USDC` directly on-chain by swapping free Friendbot XLM via Stellar Testnet's live XLM/USDC liquidity pool using a `pathPaymentStrictReceive` operation (never share or commit secret keys).

---

## Known Limitations & Honest Status

Full details are maintained in [docs/handover/KNOWN_LIMITATIONS.md](docs/handover/KNOWN_LIMITATIONS.md). Key points:
- **Varial Wallet Extension UI:** Varial Wallet detects and connects cleanly inside OrbitOps (`Testnet Ready`, live Horizon trustline pre-flight check passing), but live popup **signing** hit an upstream Varial Testnet UI cache issue (`Activate your wallet` / `INSUFFICIENT FUNDS FOR FEE` despite `10,000 XLM` confirmed on Horizon). On-chain non-custodial USDC settlement itself is verified end-to-end via `pnpm test:testnet` (`2/2 passed`, ledger `6383303`).
- **Deprecated Wallet SDK Warning:** `frontend/` currently uses `@stellar/freighter-api@3.1.0` (backwards-compatible with Varial Wallet); migration to `@stellar/varial-sdk` is planned.
- **Testnet Only:** Mainnet is intentionally blocked by startup validation in `backend/src/config/env.ts`.
- **MVP Scaling Boundaries:** Local disk upload storage (`STORAGE_DRIVER=local`), in-memory rate limiting, single-instance confirmation worker, and `take: 200` caps on legacy list endpoints (cursor/page pagination is implemented on `GET /api/audit`).
- **Frontend Tooling:** `frontend/` currently has TypeScript + Vite build checks but no automated Vitest/Playwright/ESLint scripts yet.
- **Deferred Enhancements:** Admin manual resolution workflow for `RECONCILIATION_REQUIRED` payments, dedicated `gstin` DB column (currently stored in invoice notes), cookie/refresh-token auth, and upstream major upgrades noted in `pnpm audit --prod`.

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [docs/handover/BACKEND_ARCHITECTURE.md](docs/handover/BACKEND_ARCHITECTURE.md) | Service layout, state machines, and security model |
| [docs/handover/API_INTEGRATION_GUIDE.md](docs/handover/API_INTEGRATION_GUIDE.md) | Endpoint guide, envelopes, RBAC, and headers |
| [docs/handover/STELLAR_INTEGRATION_CONTRACT.md](docs/handover/STELLAR_INTEGRATION_CONTRACT.md) | Stellar Testnet asset, XDR build, anti-tamper & verify contract |
| [docs/handover/DATABASE_SCHEMA_GUIDE.md](docs/handover/DATABASE_SCHEMA_GUIDE.md) | PostgreSQL + Prisma models, precision & migration history |
| [docs/handover/ENVIRONMENT_SETUP.md](docs/handover/ENVIRONMENT_SETUP.md) | Full env var reference across all services |
| [docs/handover/RUNBOOK.md](docs/handover/RUNBOOK.md) | Operational diagnostics and troubleshooting |
| [docs/handover/KNOWN_LIMITATIONS.md](docs/handover/KNOWN_LIMITATIONS.md) | Verified scope, Testnet proof & caveats |
| [.planning/FREIGHTER-INTEGRATION-CONTRACT.md](.planning/FREIGHTER-INTEGRATION-CONTRACT.md) | Browser wallet integration & signing contract |
| [.planning/phases/09-system-integration/SPEC.md](.planning/phases/09-system-integration/SPEC.md) | Full-stack integration requirements & acceptance criteria |
| [backend/README.md](backend/README.md) · [ai-service/README.md](ai-service/README.md) | Service-specific guides |
