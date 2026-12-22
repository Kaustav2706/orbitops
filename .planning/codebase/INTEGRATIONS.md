---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
# External Integrations

**Analysis Date:** 2026-12-22

## APIs & External Services

**Blockchain — Stellar Testnet:**
- **Stellar Testnet Horizon API** (`https://horizon-testnet.stellar.org`, configurable via `STELLAR_HORIZON_URL`) — Primary blockchain gateway used by `HorizonStellarGateway` (`backend/src/modules/stellar/stellar.client.ts`) for:
  - Verifying configured USDC asset/issuer existence (`assets().forCode().forIssuer()`, cached for 5 minutes)
  - Loading account snapshots (`loadAccount`) for existence, XLM reserves/fees, USDC trustline authorization/balances, signers, and medium threshold
  - Fetching suggested base fee (`fetchBaseFee`)
  - Submitting Freighter-signed payment XDR transactions (`submitTransaction`)
  - Verifying confirmed ledger transactions and operations (`transactions().transaction()`, `operations().forTransaction()`)
  - SDK/Client: `@stellar/stellar-sdk` `^13.3.0` (`Horizon.Server`)
  - Auth: None (public Testnet Horizon endpoint)
- **Stellar Testnet Soroban RPC URL** (`https://soroban-testnet.stellar.org`, configurable via `STELLAR_RPC_URL`) — Validated in `backend/src/config/env.ts` and exposed via `GET /api/stellar/config` (`backend/src/modules/stellar/stellar.controller.ts`), along with `STELLAR_USDC_ASSET_ID` (`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`). No runtime RPC client calls are currently implemented in `backend/src/modules/stellar/stellar.client.ts`; all settlement operations use Classic Stellar Horizon payment operations.
- **Stellar Expert Testnet Explorer** (`https://stellar.expert/explorer/testnet/tx`, overridable via `VITE_STELLAR_EXPLORER_TX_BASE`) — External read-only transaction link builder in `frontend/src/lib/format.ts` (`buildStellarExplorerTxUrl`).
- **Stellar Testnet Friendbot & Circle USDC Faucet** — Documented manual external setup services (`backend/README.md`, error messages in `backend/src/modules/stellar/stellar.controller.ts` and `backend/src/modules/payments/payments.service.ts`). No automated Friendbot HTTP calls exist in application code.
- **Testnet Lock:** `backend/src/config/env.ts` and `backend/src/config/stellar.config.ts` hard-restrict `STELLAR_NETWORK` to `'testnet'`, `STELLAR_NETWORK_PASSPHRASE` to `'Test SDF Network ; September 2015'`, and `STELLAR_USDC_ASSET_CODE` to `'USDC'` (default issuer: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`). Mainnet is rejected at startup.

**Wallet Integration — Freighter Browser Extension:**
- **Freighter Wallet** — Client-side non-custodial Ed25519 signing via `@stellar/freighter-api` `^3.1.0` in `frontend/src/lib/freighter.ts`.
  - Functions used: `isConnected`, `requestAccess`, `getAddress`, `getNetworkDetails`, `signTransaction`.
  - Client-side guards in `signPreparedXdrWithFreighter()`: enforces `EXPECTED_TESTNET_PASSPHRASE` (`'Test SDF Network ; September 2015'`), confirms connected wallet address matches `expectedSourceWallet`, and returns `signedTxXdr` to the backend.
  - Private keys and seed phrases never leave the browser extension; backend verifies Ed25519 signatures and signing thresholds against Horizon account signers in `backend/src/modules/stellar/transaction-verifier.ts`.

**AI & LLM Extraction Providers (in `ai-service/`):**
- **OpenAI Chat Completions API** (`https://api.openai.com/v1/chat/completions`) — Implemented in `ai-service/app/providers/openai_provider.py`.
  - Activated when: `AI_PROVIDER=openai` (default model: `gpt-4o-mini`, override via `AI_MODEL`).
  - SDK/Client: Direct REST call via `httpx.AsyncClient` with `response_format: { type: "json_object" }` and `temperature: 0`.
  - Auth: `Authorization: Bearer <AI_API_KEY>`.
- **Google Gemini API** (`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`) — Implemented in `ai-service/app/providers/gemini_provider.py`.
  - Activated when: `AI_PROVIDER=gemini` (default model: `gemini-2.0-flash`, override via `AI_MODEL`).
  - SDK/Client: Direct REST call via `httpx.AsyncClient` with `responseMimeType: "application/json"` and `temperature: 0`.
  - Auth: `x-goog-api-key: <AI_API_KEY>` header.
- **Deterministic Mock Provider** — No external API calls:
  - Python: `DeterministicMockProvider` in `ai-service/app/providers/deterministic_parser.py` (when `ai-service` `AI_PROVIDER=mock`).
  - Node.js: `MockAIProvider` in `backend/src/services/ai/mock-ai.provider.ts` (when backend `AI_DRIVER=mock`).
- **Untrusted Input Guardrails:** `ai-service/app/security.py` strips control characters, caps text length at `40_000` chars, wraps document text in `<UNTRUSTED_INVOICE_DOCUMENT nonce="...">` tags, and flags regex-matched prompt injection patterns (`PROMPT_INJECTION_DETECTED`). LLM JSON output is parsed with `parse_float=Decimal` and validated strictly by Pydantic v2 in `ai-service/app/providers/base.py` and re-validated by Zod in `backend/src/services/ai/fastapi-ai.client.ts`.

**OCR Engines (Local / In-Process in `ai-service/`):**
- **PyMuPDF (`fitz`)** — Native PDF text extraction and page rasterization (`ai-service/app/ocr/document_reader.py`).
- **OpenCV + Pillow** — Image preprocessing (`ai-service/app/ocr/image_preprocess.py`).
- **PaddleOCR** (optional, `.[paddle]`) / **RapidOCR ONNX Runtime** (default fallback) — Local OCR via `UnifiedOcrEngine` in `ai-service/app/ocr/paddle_ocr.py`. No external OCR cloud service is used.

**Frontend Fonts:**
- **Google Fonts** (`https://fonts.googleapis.com`, `https://fonts.gstatic.com`) — Loads `Inter` and `JetBrains Mono` stylesheets in `frontend/index.html`.

**Internal Service-to-Service HTTP Calls:**
- **Frontend → Backend (`frontend/src/lib/api.ts`):**
  - Base URL: `VITE_API_BASE_URL` (default `http://localhost:4000`).
  - Transport: native `fetch` with `X-Request-Id` (UUID), `Authorization: Bearer <token>`, `x-workspace-id: <uuid>`, and `Idempotency-Key` headers.
  - Endpoints span `/api/health`, `/api/auth/*`, `/api/workspaces/*`, `/api/policies`, `/api/vendors/*`, `/api/invoices/*`, `/api/approvals/*`, `/api/stellar/*`, `/api/payments/*`, `/api/audit`.
  - **Demo Mode bypass:** When `VITE_DEMO_MODE=true`, `frontend/src/lib/api.ts` swaps `realApi` for in-memory `demoApi` (`frontend/src/lib/demoData.ts`) with no backend requests.
- **Backend → AI Service (`backend/src/services/ai/fastapi-ai.client.ts`):**
  - Activated when: `AI_DRIVER=fastapi` (default is `mock`).
  - Target URL: `${AI_SERVICE_URL}/internal/v1/extract-invoice` (default `http://127.0.0.1:8000`).
  - Method/Payload: `POST` `multipart/form-data` containing `file` (blob), `invoice_id`, and `mime_type`.
  - Auth: `X-Internal-Service-Key: <AI_SERVICE_SECRET>` verified via constant-time `hmac.compare_digest` in `ai-service/app/security.py` against `INTERNAL_SERVICE_SECRET` (minimum 32 characters).
  - Tracing: Propagates `X-Request-Id`.
  - Timeout/Fault Isolation: `AbortController` timeout (`AI_SERVICE_TIMEOUT_MS`, default `45000` ms); upstream `413` → `400`, `504` → `504`, unreachable → `503 AI_SERVICE_UNAVAILABLE`, malformed JSON/schema → `502 MALFORMED_AI_RESPONSE`.
  - Health endpoint: `GET /health` on `ai-service/app/main.py` (unauthenticated; reports `status`, `service`, `provider`).

## Data Storage

**Databases:**
- **PostgreSQL `>=16`**
  - Connection: `DATABASE_URL` (`backend/src/config/env.ts`, `backend/prisma/schema.prisma`)
  - Client: `@prisma/client` `^6.16.0` singleton (`prisma` exported from `backend/src/config/database.ts`, attached to `globalThis.__orbitopsPrisma` outside production)
  - Models: `User`, `Workspace`, `WorkspaceMember`, `WorkspacePolicy`, `Vendor`, `Invoice`, `InvoiceExtraction`, `PolicyEvaluation`, `ApprovalRequest`, `ApprovalDecision`, `Payment`, `PaymentReceipt`, `AuditEvent`
  - Migrations: 6 migrations under `backend/prisma/migrations/`
  - Note: `ai-service` is strictly stateless with **no** database access or ORM.

**File Storage:**
- **Local filesystem only** (`STORAGE_DRIVER=local`) — Implemented in `backend/src/services/storage/local-storage.service.ts`.
  - Root directory: `UPLOAD_DIR` (default `./uploads`, resolved outside public static routes).
  - Supported formats: PDF, PNG, JPEG, WEBP — verified by magic-byte signature, file extension, MIME type, and `MAX_UPLOAD_MB` (default `10` MB).
  - Storage layout: `<UPLOAD_DIR>/<workspaceId>/<uuid>.<canonicalExt>` written with `{ flag: 'wx' }` and path-traversal regex checks.
  - Access: Served only through authenticated `GET /api/invoices/:id/document` with workspace isolation.
  - Receipt PDFs: Generated in-memory via `pdfkit` (`backend/src/modules/receipts/receipts.pdf.ts`) and streamed directly without persisting PDFs to disk.

**Caching:**
- **In-memory only (no Redis/Memcached):**
  - Horizon USDC asset verification cache (5-minute TTL) inside `HorizonStellarGateway` (`backend/src/modules/stellar/stellar.client.ts`).
  - Frontend TanStack Query client cache (`staleTime: 10_000` ms) in `frontend/src/main.tsx`.
  - Background worker retry counter `Map` (`attemptsByPaymentId`) in `backend/src/jobs/payment-confirmation.job.ts`.

**Background Processing:**
- **In-process polling worker** (`PaymentConfirmationWorker` in `backend/src/jobs/payment-confirmation.job.ts`):
  - Controlled by `STELLAR_CONFIRMATION_WORKER_ENABLED` (default `'false'`, always disabled in `NODE_ENV=test`).
  - Polls up to 25 `SUBMITTED` / `RECONCILIATION_REQUIRED` payments every `STELLAR_CONFIRM_POLL_INTERVAL_MS` (default `5000` ms), bounded to `STELLAR_CONFIRM_MAX_ATTEMPTS` (default `12`) attempts per payment.

## Authentication & Identity

**Auth Provider:**
- **Custom JWT + Argon2id** (no external IdP such as Auth0, Clerk, or Supabase Auth).
  - Password hashing: `argon2` (`argon2id`, 64 MiB memory, 3 iterations, parallelism 1) in `backend/src/utils/password.ts`.
  - Token issuance/verification: HS256 JWT via `jsonwebtoken` with `issuer: 'orbitops-backend'`, `sub: userId` (UUID), `email`, and TTL `JWT_EXPIRES_IN` (default `'1d'`) in `backend/src/utils/jwt.ts`.
  - Request auth middleware: `requireAuth` (`backend/src/middleware/auth.middleware.ts`) parses `Authorization: Bearer <token>`, verifies JWT, and re-loads the user record from PostgreSQL.
  - Multi-tenant RBAC: `WorkspaceRole` enum (`ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`) scoped via `x-workspace-id` header and enforced by `backend/src/middleware/role.middleware.ts`.
  - Client session persistence: `window.localStorage` (`orbitops.accessToken`, `orbitops.workspaceId`, `orbitops.workspaceRole`) in `frontend/src/lib/session.ts`.
- **Internal Microservice Auth:**
  - Shared-secret header `X-Internal-Service-Key` validated with constant-time comparison (`hmac.compare_digest`) in `ai-service/app/security.py`.

## Monitoring & Observability

**Error Tracking:**
- None (no Sentry, Bugsnag, or Rollbar integration detected).

**Logs:**
- **Backend:** Structured JSON logging via `pino` and `pino-http` (`backend/src/utils/logger.ts`, `backend/src/app.ts`) with `X-Request-Id` generation/echoing and redaction of `authorization`, `cookie`, `x-internal-service-key`, passwords, secrets, API keys, `privateKey`, `seedPhrase`, `signedXdr`, `unsignedXdr`, `xdr`, and `token`. Set to `silent` in `NODE_ENV=test`.
- **AI Service:** Python stdlib `logging` (`orbitops-ai-service`) configured via `LOG_LEVEL` (`ai-service/app/main.py`).
- **Health Checks:**
  - Backend: `GET /api/health` (`backend/src/modules/health/health.controller.ts`) executes `SELECT 1` against PostgreSQL and returns `200` (`ok`) or `503` (`degraded`).
  - AI Service: `GET /health` (`ai-service/app/main.py`).

**API Documentation:**
- OpenAPI 3.1.0 spec and interactive Swagger UI mounted at `GET /api/docs`, `GET /api/docs.json`, and `GET /api/docs/openapi.json` (`backend/src/docs/openapi.ts`). `ai-service` disables public FastAPI docs (`docs_url=None`, `redoc_url=None`, `openapi_url=None`).

## CI/CD & Deployment

**Hosting:**
- Not configured in repository (no Dockerfile, `docker-compose`, Vercel/Netlify/Render/Railway/Fly/Kubernetes manifests detected).

**CI Pipeline:**
- None detected (no `.github/workflows` or other CI YAML files present).

## Environment Configuration

**Required env vars (names only; see `.env.example` files and `docs/handover/ENVIRONMENT_SETUP.md`):**
- **Backend (`backend/src/config/env.ts`):**
  - Core: `NODE_ENV`, `PORT`, `LOG_LEVEL`, `DATABASE_URL`, `JWT_SECRET` (min 32 chars), `JWT_EXPIRES_IN`, `FRONTEND_ORIGIN`
  - Stellar: `STELLAR_NETWORK` (`'testnet'`), `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL`, `STELLAR_NETWORK_PASSPHRASE`, `STELLAR_USDC_ASSET_CODE`, `STELLAR_USDC_ISSUER`, `STELLAR_USDC_ASSET_ID`, `STELLAR_TX_TIMEOUT_SECONDS`, `STELLAR_MAX_FEE_BASE_UNITS`, `STELLAR_HTTP_TIMEOUT_MS`, `STELLAR_CONFIRM_POLL_INTERVAL_MS`, `STELLAR_CONFIRM_MAX_ATTEMPTS`, `STELLAR_CONFIRMATION_WORKER_ENABLED`
  - AI: `AI_DRIVER` (`mock`|`fastapi`), `AI_PROVIDER` (`mock`|`openai`|`gemini`), `AI_API_KEY` (conditional), `AI_MODEL`, `AI_SERVICE_URL`, `AI_SERVICE_SECRET` (min 32 chars when `AI_DRIVER=fastapi`), `AI_SERVICE_TIMEOUT_MS`
  - Storage: `STORAGE_DRIVER` (`local`), `UPLOAD_DIR`, `MAX_UPLOAD_MB`
  - E2E test only (optional): `STELLAR_TESTNET_SOURCE_SECRET` (used by `pnpm test:testnet`, never committed)
- **Frontend (`frontend/src/vite-env.d.ts`):**
  - `VITE_API_BASE_URL`, `VITE_STELLAR_EXPLORER_TX_BASE`, `VITE_DEMO_MODE`
- **AI Service (`ai-service/app/config.py`):**
  - `HOST`, `PORT`, `LOG_LEVEL`, `INTERNAL_SERVICE_SECRET` (min 32 chars), `MAX_FILE_MB`, `MAX_PDF_PAGES`, `MAX_IMAGE_PIXELS`, `PDF_RENDER_DPI`, `MAX_CONCURRENT_EXTRACTIONS`, `EXTRACTION_TIMEOUT_SECONDS`, `AI_PROVIDER` (`mock`|`openai`|`gemini`), `AI_API_KEY` (conditional), `AI_MODEL`

**Secrets location:**
- Local `.env` files per service (gitignored; only `.env.example` templates exist in `backend/`, `frontend/`, and `ai-service/`). No cloud secrets manager integration is detected.

## Webhooks & Callbacks

**Incoming:**
- None (no webhook receiver routes exist in `backend/src/app.ts` or `ai-service/app/main.py`).

**Outgoing:**
- None (payment settlement confirmation uses pull-based Horizon polling via `GET /api/payments/:id/verify` and `PaymentConfirmationWorker` rather than outbound webhooks or Horizon SSE streams).

---

*Integration audit: 2026-12-22*
