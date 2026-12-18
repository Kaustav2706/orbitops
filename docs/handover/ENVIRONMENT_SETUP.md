# OrbitOps — Environment Setup Guide

Copy `.env.example` into `.env` in both `backend/` and `ai-service/`. Never commit `.env` files or place real credentials into `.env.example`.

---

## 1. Backend Variables (`backend/.env`)

Validated strictly at startup by Zod (`backend/src/config/env.ts`):

| Variable | Required | Default | Description & Safety Rule |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production`. Stack traces & raw DB error strings suppressed in `production`. |
| `PORT` | No | `4000` | Express HTTP port (`1`–`65535`). |
| `LOG_LEVEL` | No | `info` | Pino log level (`fatal`..`silent`). Overridden to `silent` in `test`. |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string (`postgresql://USER:PASSWORD@HOST:5432/orbitops?schema=public`). |
| `JWT_SECRET` | **Yes** | — | Minimum **32 characters** (`crypto.randomBytes(32).toString('hex')`). Used for HS256 signing. |
| `JWT_EXPIRES_IN` | No | `1d` | Access token TTL (e.g. `15m`, `1h`, `1d`). |
| `FRONTEND_ORIGIN` | No | `http://localhost:5173` | Exact allowed CORS origin with credentials enabled. Set explicitly per deployment environment. |
| `STELLAR_NETWORK` | No | `testnet` | Locked strictly to `'testnet'`. Mainnet is rejected at startup. |
| `STELLAR_RPC_URL` | No | `https://soroban-testnet.stellar.org` | Valid Stellar Testnet RPC URL. |
| `STELLAR_HORIZON_URL` | No | `https://horizon-testnet.stellar.org` | Valid Stellar Testnet Horizon URL. |
| `STELLAR_NETWORK_PASSPHRASE` | No | `Test SDF Network ; September 2015` | Locked strictly to Stellar Testnet passphrase. |
| `STELLAR_USDC_ASSET_CODE` | No | `USDC` | Locked strictly to `USDC`. |
| `STELLAR_USDC_ISSUER` | No | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` | 56-char official Circle Testnet USDC issuer. |
| `STELLAR_USDC_ASSET_ID` | No | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | Testnet USDC SAC identifier. |
| `STELLAR_TX_TIMEOUT_SECONDS` | No | `180` | Prepared XDR expiration window (`30`–`600`). |
| `STELLAR_MAX_FEE_BASE_UNITS` | No | `100000` | Maximum permitted tx fee (`100`–`10000000` base units). |
| `STELLAR_HTTP_TIMEOUT_MS` | No | `15000` | Horizon request timeout (`2000`–`60000`). |
| `STELLAR_CONFIRM_POLL_INTERVAL_MS` | No | `5000` | Background confirmation worker poll interval (`1000`–`60000`). |
| `STELLAR_CONFIRM_MAX_ATTEMPTS` | No | `12` | Max confirmation attempts per submitted payment (`1`–`100`). |
| `STELLAR_CONFIRMATION_WORKER_ENABLED` | No | `false` | `'true'` \| `'false'`. Set `'true'` in long-running server processes to auto-reconcile `SUBMITTED` payments. |
| `AI_DRIVER` | No | `mock` | `'mock'` \| `'fastapi'`. Use `'fastapi'` when running `ai-service/`. |
| `AI_SERVICE_URL` | Conditional | `http://127.0.0.1:8000` | URL of Python `ai-service` (loopback or private VPC). |
| `AI_SERVICE_SECRET` | Conditional | `''` | Shared internal secret (**>= 32 chars required** whenever `AI_DRIVER=fastapi`). Must match `ai-service/.env` `INTERNAL_SERVICE_SECRET`. |
| `AI_SERVICE_TIMEOUT_MS` | No | `45000` | Node → Python extraction timeout (`1000`–`120000`). |
| `AI_PROVIDER` | No | `mock` | `'mock'` \| `'openai'` \| `'gemini'`. |
| `AI_API_KEY` | Conditional | `''` | Required if `AI_DRIVER=mock` and `AI_PROVIDER` is `'openai'` or `'gemini'`. |
| `AI_MODEL` | No | `''` | Optional model override string. |
| `STORAGE_DRIVER` | No | `local` | Private file storage driver (`'local'`). |
| `UPLOAD_DIR` | No | `./uploads` | Directory outside public static routes where uploaded invoice PDFs/images are stored. |
| `MAX_UPLOAD_MB` | No | `10` | Max invoice file upload size in MB (`1`–`50`). |

### Optional Local E2E Test Variable (Never Stored in `.env.example`)
- `STELLAR_TESTNET_SOURCE_SECRET`: Optional `S...` Testnet secret key funded with Circle Testnet USDC (`https://faucet.circle.com/`) used **only** by `corepack pnpm test:testnet`. Never commit or expose this key.

---

## 2. Python AI Service Variables (`ai-service/.env`)

Validated by Pydantic Settings (`ai-service/app/config.py`):

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `HOST` | No | `127.0.0.1` | Bind host (keep loopback/private network only). |
| `PORT` | No | `8000` | FastAPI uvicorn port. |
| `LOG_LEVEL` | No | `INFO` | Python logger level. |
| `INTERNAL_SERVICE_SECRET` | **Yes** | — | Required shared secret (>= 32 chars); compared constant-time against `X-Internal-Service-Key`. |
| `MAX_FILE_MB` | No | `10` | Upload cap enforced inside streaming reader. |
| `MAX_PDF_PAGES` | No | `15` | Page count guard against zip/PDF bombs. |
| `MAX_IMAGE_PIXELS` | No | `25000000` | Decompression pixel cap against decompression bombs. |
| `PDF_RENDER_DPI` | No | `200` | Rasterization DPI for scanned PDFs. |
| `MAX_CONCURRENT_EXTRACTIONS` | No | `4` | Async semaphore cap for concurrent OCR/LLM tasks. |
| `EXTRACTION_TIMEOUT_SECONDS` | No | `40` | Processing timeout before returning structured timeout error. |
| `AI_PROVIDER` | No | `mock` | `'mock'` \| `'openai'` \| `'gemini'`. |
| `AI_API_KEY` | Conditional | `''` | Provider API key when using `openai` or `gemini`. |
| `AI_MODEL` | No | `''` | Optional model name override. |
