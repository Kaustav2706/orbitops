---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
# Technology Stack

**Analysis Date:** 2026-12-22

## Languages

**Primary:**
- TypeScript `^5.8.2` (`backend/package.json`) — Backend REST API, middleware, Prisma integration, Stellar Testnet SDK layer, Vitest suites (`backend/src/**/*.ts`, `backend/tests/**/*.ts`)
- TypeScript `^5.7.3` (`frontend/package.json`) — React SPA, API client, Freighter wallet wrapper, UI pages/components (`frontend/src/**/*.{ts,tsx}`)
- Python `>=3.11` (`ai-service/pyproject.toml`) — Stateless FastAPI PDF/image/OCR/LLM invoice extraction microservice (`ai-service/app/**/*.py`, `ai-service/tests/**/*.py`)

**Secondary:**
- SQL (PostgreSQL) — Prisma schema migrations under `backend/prisma/migrations/`
- CSS (Tailwind CSS v3) — Design tokens and utility styling in `frontend/src/index.css` and `frontend/tailwind.config.js`
- HTML — SPA shell in `frontend/index.html`

## Runtime

**Environment:**
- Node.js `>=22.0.0` (declared in `backend/package.json` `engines.node`; verified on Node.js 24 per `backend/README.md`) — Backend API runtime and Vite/TypeScript build tooling
- Python `>=3.11` (declared in `ai-service/pyproject.toml`; `ai-service/README.md` notes compatibility with Python 3.14 via `rapidocr-onnxruntime` fallback) — AI/OCR extraction microservice runtime
- Browser (ES2022 + DOM, `frontend/tsconfig.app.json`) — Frontend React SPA runtime (requires Freighter browser extension for live transaction signing)

**Package Manager:**
- **Backend:** `pnpm@10.6.5` (`backend/package.json` `packageManager`, `backend/pnpm-workspace.yaml`)
  - Lockfile: `present` (`backend/pnpm-lock.yaml`)
- **Frontend:** `npm` (implied by lockfile)
  - Lockfile: `present` (`frontend/package-lock.json`)
- **AI Service:** `pip` with PEP 621 `pyproject.toml` (`ai-service/pyproject.toml`)
  - Lockfile: `missing` (uses `>=` version constraints in `ai-service/pyproject.toml`)

## Frameworks

**Core:**
- Express `^4.21.2` (`backend/package.json`, `backend/src/app.ts`) — Backend HTTP server and modular REST API router (`/api/*`)
- React `^19.0.0` & React DOM `^19.0.0` (`frontend/package.json`, `frontend/src/main.tsx`) — Frontend UI framework
- React Router DOM `^7.2.0` (`frontend/package.json`, `frontend/src/App.tsx`) — Client-side routing
- TanStack React Query `^5.66.0` (`frontend/package.json`, `frontend/src/main.tsx`) — Server-state caching, querying, and mutations (`staleTime: 10_000`, `retry: 1` queries, `retry: 0` mutations)
- FastAPI `>=0.115.0` (`ai-service/pyproject.toml`, `ai-service/app/main.py`) — Internal HTTP API for document extraction (`/health`, `/internal/v1/extract-invoice`)
- Uvicorn `>=0.32.0` (`ai-service/pyproject.toml`) — ASGI server running `ai-service`
- Prisma `^6.16.0` (`@prisma/client` and CLI `prisma` in `backend/package.json`, `backend/prisma/schema.prisma`) — PostgreSQL ORM and migration toolchain

**Testing:**
- Vitest `^3.1.1` (`backend/package.json`, `backend/vitest.config.ts`, `backend/vitest.testnet.config.ts`) — Backend unit, PostgreSQL integration, and live Stellar Testnet E2E test runner
- Supertest `^7.1.0` (`backend/package.json`) — HTTP assertions against Express app in backend integration tests
- pytest `>=8.3.0` & pytest-asyncio `>=0.24.0` (`ai-service/pyproject.toml`, `ai-service/tests/`) — Python AI/OCR extraction tests
- Frontend automated test runner: Not detected (`frontend/package.json` contains `dev`, `build`, `typecheck`, `preview` scripts only)

**Build/Dev:**
- `tsx` `^4.19.3` (`backend/package.json`) — TypeScript watch/execution for backend dev server (`tsx watch src/server.ts`)
- TypeScript compiler `tsc` (`backend/tsconfig.build.json`) — Compiles backend `src/` to `dist/` with strict flags (`NodeNext` module resolution)
- Vite `^6.1.0` & `@vitejs/plugin-react` `^4.3.4` (`frontend/package.json`, `frontend/vite.config.ts`) — Frontend dev server (port `5173`), preview server (port `4173`), and production bundler
- Tailwind CSS `^3.4.17`, PostCSS `^8.5.3`, Autoprefixer `^10.4.20` (`frontend/package.json`, `frontend/tailwind.config.js`, `frontend/postcss.config.js`) — Utility-first styling pipeline
- ESLint `^9.24.0` + `typescript-eslint` `^8.29.1` + `eslint-config-prettier` `^10.1.2` (`backend/eslint.config.mjs`) — Backend strict type-checked linting
- Prettier `^3.5.3` (`backend/.prettierrc`) — Backend formatting (`semi: true`, `singleQuote: true`, `trailingComma: "all"`, `printWidth: 100`, `tabWidth: 2`)

## Key Dependencies

**Critical — Backend (`backend/package.json`):**
- `@stellar/stellar-sdk` `^13.3.0` — Horizon Testnet client (`Horizon.Server`), `Asset`, `Account`, `Operation.payment`, `TransactionBuilder`, `Keypair`, `StrKey`, `Networks.TESTNET` (`backend/src/config/stellar.config.ts`, `backend/src/modules/stellar/`)
- `@prisma/client` `^6.16.0` — Typed PostgreSQL queries and transactions (`backend/src/config/database.ts`)
- `zod` `^3.24.2` — Startup env validation (`backend/src/config/env.ts`), request validation middleware (`backend/src/middleware/validate.middleware.ts`), JWT claim checks (`backend/src/utils/jwt.ts`), AI extraction response validation (`backend/src/services/ai/fastapi-ai.client.ts`), Stellar public key validation (`backend/src/utils/stellar-address.ts`)
- `argon2` `^0.45.3` — Argon2id password hashing (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) in `backend/src/utils/password.ts`
- `jsonwebtoken` `^9.0.3` — HS256 JWT signing/verification (`iss: 'orbitops-backend'`) in `backend/src/utils/jwt.ts`
- `multer` `^2.5.0` — Memory-buffered single-file multipart upload handling (`backend/src/middleware/upload.middleware.ts`)
- `pdfkit` `^0.21.0` — Server-side A4 PDF payment receipt generation (`backend/src/modules/receipts/receipts.pdf.ts`)
- `swagger-ui-express` `^5.0.1` — Interactive OpenAPI 3.1.0 docs served at `/api/docs` (`backend/src/docs/openapi.ts`)

**Critical — Frontend (`frontend/package.json`):**
- `@stellar/freighter-api` `^3.1.0` — Non-custodial browser wallet extension bridge (`isConnected`, `requestAccess`, `getAddress`, `getNetworkDetails`, `signTransaction`) in `frontend/src/lib/freighter.ts`
- `@tanstack/react-query` `^5.66.0` — Server state management
- `react-router-dom` `^7.2.0` — SPA routing
- `lucide-react` `^0.475.0` — UI icon library

**Critical — AI Service (`ai-service/pyproject.toml`):**
- `pydantic` `>=2.9.0` & `pydantic-settings` `>=2.6.0` — Strict `extra="forbid"` schemas, exact `DecimalString` validation (rejects raw floats, caps at 7 decimals), and env config (`ai-service/app/schemas/extraction.py`, `ai-service/app/config.py`)
- `python-multipart` `>=0.0.12` — Multipart form file upload parsing in FastAPI
- `pymupdf` `>=1.25.0` (`fitz`) — Native PDF text extraction and fallback page rasterization (`ai-service/app/ocr/document_reader.py`)
- `opencv-python-headless` `>=4.10.0` & `pillow` `>=11.0.0` — Image validation, decompression-bomb protection, grayscale/CLAHE/denoise preprocessing, and upscaling (`ai-service/app/ocr/image_preprocess.py`)
- `rapidocr-onnxruntime` `>=1.2.3` & `onnxruntime` `>=1.19.0` — Default OCR fallback running PP-OCR ONNX models (`ai-service/app/ocr/paddle_ocr.py`)
- `paddleocr` `>=2.9.0` & `paddlepaddle` `>=2.6.0` — Optional extra (`pip install -e ".[paddle]"`) preferred at runtime if importable (Python `<=3.12`)
- `httpx` `>=0.27.0` — Async HTTP client for OpenAI and Gemini REST API calls (`ai-service/app/providers/openai_provider.py`, `ai-service/app/providers/gemini_provider.py`)

**Infrastructure (Backend `backend/package.json`):**
- `helmet` `^8.1.0` — HTTP security headers (CSP relaxed strictly for Swagger UI in `backend/src/docs/openapi.ts`)
- `cors` `^2.8.5` — Single-origin CORS with `credentials: true` (`FRONTEND_ORIGIN`)
- `express-rate-limit` `^7.5.0` — API (`300 req / 15 min`) and auth (`30 req / 15 min`) rate limiters (`backend/src/middleware/rate-limit.middleware.ts`)
- `pino` `^9.6.0` & `pino-http` `^10.4.0` — Structured JSON logging with secret/XDR field redaction and `X-Request-Id` correlation (`backend/src/utils/logger.ts`, `backend/src/app.ts`)
- `dotenv` `^16.4.7` — Loads `.env` variables at startup (`backend/src/config/env.ts`)

**Monetary Precision:**
- No external decimal library in Node.js — exact 7-decimal Stellar asset base-unit arithmetic is implemented with native `BigInt` in `backend/src/utils/money.ts` and persisted as PostgreSQL `Decimal(18, 7)` in `backend/prisma/schema.prisma`.
- Python uses stdlib `decimal.Decimal` (`json.loads(..., parse_float=Decimal, parse_int=Decimal)` in `ai-service/app/providers/base.py`) and rejects raw Python `float` values for monetary amounts (`ai-service/app/schemas/extraction.py`).

## Configuration

**Environment:**
- Backend env template: `backend/.env.example` (present; contents not read) — validated at boot by `parseEnv()` in `backend/src/config/env.ts` using Zod (`dotenv.config({ quiet: true })`).
- Frontend env template: `frontend/.env.example` (present; contents not read) — typed via `frontend/src/vite-env.d.ts` (`VITE_API_BASE_URL`, `VITE_STELLAR_EXPLORER_TX_BASE`, `VITE_DEMO_MODE`).
- AI Service env template: `ai-service/.env.example` (present; contents not read) — validated at boot by `Settings` (`pydantic-settings`) in `ai-service/app/config.py`.
- Key startup invariants:
  - `STELLAR_NETWORK` is locked to `'testnet'` and `STELLAR_NETWORK_PASSPHRASE` is locked to `'Test SDF Network ; September 2015'`.
  - `JWT_SECRET` must be `>= 32` characters.
  - `AI_SERVICE_SECRET` (backend) and `INTERNAL_SERVICE_SECRET` (ai-service) must be `>= 32` characters when `AI_DRIVER=fastapi`.
  - `AI_API_KEY` is required when `AI_PROVIDER` is `'openai'` or `'gemini'`.
- pnpm native build allowlist (`backend/pnpm-workspace.yaml`): `@prisma/client`, `@prisma/engines`, `argon2`, `esbuild`, `prisma` (note: `argon2` is in `pnpm-workspace.yaml` though omitted from `backend/package.json` `pnpm.onlyBuiltDependencies`).

**Build:**
- Backend: `backend/tsconfig.json`, `backend/tsconfig.build.json`, `backend/eslint.config.mjs`, `backend/.prettierrc`, `backend/.prettierignore`, `backend/vitest.config.ts`, `backend/vitest.testnet.config.ts`
- Frontend: `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`, `frontend/vite.config.ts`, `frontend/tailwind.config.js`, `frontend/postcss.config.js`
- AI Service: `ai-service/pyproject.toml` (`[tool.pytest.ini_options]`)
- Note on strict TypeScript (`backend/tsconfig.json`): enables `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `useUnknownInCatchVariables`. Frontend (`frontend/tsconfig.app.json`) enables `strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`, `noUncheckedSideEffectImports`.

## Platform Requirements

**Development:**
- Node.js `>=22.0.0` with Corepack (`pnpm@10.6.5`) for `backend/`
- `npm` for `frontend/`
- Python `>=3.11` virtualenv for `ai-service/`
- PostgreSQL `>=16` running locally or reachable via `DATABASE_URL`
- Optional: Freighter browser extension configured for Stellar Testnet; network access to Stellar Testnet Horizon/Friendbot/Circle faucet for live payment testing

**Production:**
- No Dockerfiles, `docker-compose*`, or CI/CD YAML pipelines are present in the repository root or service directories.
- Requires hosting for: Node.js backend process (`node dist/server.js`, with `STELLAR_CONFIRMATION_WORKER_ENABLED=true` for background reconciliation), PostgreSQL database (`prisma migrate deploy`), persistent private volume for `UPLOAD_DIR` (local filesystem driver only), Python ASGI server (`uvicorn app.main:app` bound to loopback/private VPC), and static hosting for Vite build output (`frontend/dist/`).

---

*Stack analysis: 2026-12-22*
