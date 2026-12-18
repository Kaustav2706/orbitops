# OrbitOps — Operations & Deployment Runbook

## 1. Prerequisites
- **Node.js** `>= 22.0.0` with Corepack (`corepack enable`) providing `pnpm@10.6.5`
- **PostgreSQL** `>= 16` (verified on PostgreSQL 18.6)
- **Python** `>= 3.11` (verified on Python 3.14.5) for `ai-service/`

---

## 2. Initial Setup & Migrations

### Database Setup
Create database `orbitops` and configure `DATABASE_URL` in `backend/.env`:
```bash
cd backend
corepack pnpm install
cp .env.example .env
# Edit backend/.env with valid DATABASE_URL, JWT_SECRET (>=32 chars), and AI_SERVICE_SECRET (>=32 chars if AI_DRIVER=fastapi)

corepack pnpm prisma:generate
corepack pnpm prisma:migrate:deploy
corepack pnpm exec prisma migrate status
```

### AI Service Setup
```bash
cd ai-service
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Linux/macOS:
# source .venv/bin/activate

pip install -e ".[dev]"
cp .env.example .env
# Set INTERNAL_SERVICE_SECRET to match backend AI_SERVICE_SECRET
```

---

## 3. Starting Services

### Development
```bash
# Terminal 1 — AI Service (private loopback binding)
cd ai-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Backend API
cd backend
corepack pnpm dev
```

### Production Build & Startup
```bash
cd backend
corepack pnpm exec prisma migrate deploy
corepack pnpm build
# Set NODE_ENV=production and STELLAR_CONFIRMATION_WORKER_ENABLED=true in environment
corepack pnpm start
```
Graceful shutdown listens for `SIGINT`/`SIGTERM`, stops `PaymentConfirmationWorker`, closes HTTP keep-alive sockets (`requestTimeout=60s`, `keepAliveTimeout=65s`, forced exit guard `10s`), and calls `prisma.$disconnect()`.

---

## 4. Verification & Test Commands
```bash
# Backend checks & M1-M7 Vitest suite (requires live PostgreSQL configured in backend/.env)
cd backend
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm format:check
corepack pnpm build
corepack pnpm test

# Live Stellar Testnet E2E test (requires internet access to Testnet Horizon/Friendbot;
# add STELLAR_TESTNET_SOURCE_SECRET with Circle Testnet USDC to test funded USDC DB settlement)
corepack pnpm test:testnet

# Python AI Service tests
cd ai-service
.\.venv\Scripts\python.exe -m pytest -v
```

---

## 5. Health Check & Documentation Endpoints
- **Health Check:** `GET http://localhost:4000/api/health` → returns `200 OK` (`{ success: true, data: { status: "ok", checks: { database: { status: "up" } } } }`) or `503 Service Unavailable`.
- **Swagger UI:** `http://localhost:4000/api/docs`
- **OpenAPI 3.1 JSON:** `http://localhost:4000/api/docs.json`

---

## 6. Deployment & Backup Checklist
- **Secrets:** Generate distinct 32+ char random secrets for `JWT_SECRET` and `AI_SERVICE_SECRET`; never deploy with placeholder values from `.env.example`.
- **Network Isolation:** Keep `ai-service` bound strictly to loopback or a private internal VPC subnet (never expose port `8000` publicly). Configure `FRONTEND_ORIGIN` to the exact deployed frontend URL.
- **Persistent Storage:** Back up PostgreSQL daily (point-in-time recovery recommended because `AuditEvent` and `PaymentReceipt` are compliance/financial records) and back up `UPLOAD_DIR` private invoice documents on encrypted persistent volume storage.
- **Database Migration Safety:** Always run `corepack pnpm prisma:migrate:deploy` before starting a new backend release; never run `prisma migrate reset` or modify committed migration folders.
