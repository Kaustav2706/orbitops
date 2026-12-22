---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
# Testing Patterns

**Analysis Date:** 2026-12-22

## Test Framework

**Backend (`backend/`):**
- Runner: **Vitest** `^3.1.1`
  - Standard config: `backend/vitest.config.ts` (`environment: 'node'`, `globals: true`, `setupFiles: ['tests/setup.ts']`, `include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts']`, `clearMocks: true`).
  - Live Testnet E2E config: `backend/vitest.testnet.config.ts` (`include: ['tests/e2e/**/*.test.ts']`, `testTimeout: 120_000`, `setupFiles: ['tests/setup.ts']`, `clearMocks: true`).
- HTTP Assertion Library: **Supertest** `^7.1.0` (`@types/supertest` `^6.0.3`).
- Assertions: Vitest built-in `expect`, `describe`, `it`, `vi`.

**AI Service (`ai-service/`):**
- Runner: **pytest** `>=8.3.0` + **pytest-asyncio** `>=0.24.0` (declared under `[project.optional-dependencies] dev` in `ai-service/pyproject.toml`).
- Config: `[tool.pytest.ini_options]` in `ai-service/pyproject.toml` (`testpaths = ["tests"]`, `pythonpath = ["."]`).
- HTTP Client: FastAPI `TestClient` (`fastapi.testclient.TestClient`, backed by `httpx >=0.27.0`).

**Frontend (`frontend/`):**
- **Not detected.** No test runner (Vitest, Jest, Playwright, Cypress) or test files exist in `frontend/package.json` or `frontend/src/`. Verification is limited to `npm run typecheck` and `npm run build`.

**Run Commands:**
```bash
# Backend (from backend/)
pnpm test              # Run unit + PostgreSQL integration tests (vitest run)
pnpm test:watch        # Watch mode (vitest)
pnpm test:testnet      # Run live Stellar Testnet E2E tests (vitest.testnet.config.ts)

# AI Service (from ai-service/)
pytest -v              # Run FastAPI/OCR/provider tests

# Frontend (from frontend/)
npm run typecheck      # Type-check only (no test script configured)
npm run build          # tsc -b && vite build
```

## Test File Organization

**Location:**
- All tests live in dedicated `tests/` directories (not co-located with source files).
- Backend separates tests by layer: `unit/`, `integration/`, and `e2e/`.
- `ai-service` keeps tests directly under `ai-service/tests/`.

**Structure & Inventory:**
```text
backend/tests/
├── setup.ts                                # Global env defaults for Vitest
├── unit/
│   ├── ai-extraction.test.ts               # 207 lines, 3 tests
│   ├── audit-receipts.test.ts              # 213 lines, 4 tests
│   ├── auth-security.test.ts               # 79 lines, 6 tests
│   ├── env.test.ts                         # 34 lines, 3 tests
│   ├── money.test.ts                       # 51 lines, 4 tests
│   ├── policy-engine.test.ts               # 221 lines, 7 tests
│   ├── stellar-payments.test.ts            # 266 lines, 5 tests
│   └── vendor-invoice-security.test.ts     # 159 lines, 7 tests
├── integration/
│   ├── audit-receipts.test.ts              # 651 lines, 3 tests
│   ├── auth-workspace.test.ts              # 321 lines, 5 tests
│   ├── health.test.ts                      # 62 lines, 4 tests
│   ├── invoice-extraction.test.ts          # 332 lines, 4 tests
│   ├── openapi-hardening.test.ts           # 99 lines, 2 tests
│   ├── payments-security.test.ts           # 453 lines, 4 tests
│   ├── policies-approvals.test.ts          # 605 lines, 6 tests
│   └── vendors-invoices.test.ts            # 395 lines, 4 tests
└── e2e/
    └── stellar-testnet.test.ts             # 418 lines, 2 tests (1 conditionally skipped)

ai-service/tests/
├── conftest.py                             # 6 lines (sets INTERNAL_SERVICE_SECRET default)
└── test_extraction.py                      # 214 lines, 5 tests
```

**Totals:** 17 backend test files (73 tests across unit, integration, and e2e) + 1 Python test file (5 tests).

## Test Structure

**Suite Bootstrap:**
- `backend/tests/setup.ts` loads dotenv quietly, forces `NODE_ENV = 'test'` and `AI_PROVIDER = 'mock'`, and supplies fallback defaults for `DATABASE_URL` (`orbitops_test`), `JWT_SECRET`, and `FRONTEND_ORIGIN`.
- `ai-service/tests/conftest.py` sets `INTERNAL_SERVICE_SECRET` via `os.environ.setdefault(...)` so importing `app.main` succeeds during collection without a `.env` file.

**Backend Unit Test Pattern (`backend/tests/unit/money.test.ts`):**
```ts
import { describe, expect, it } from 'vitest';
import { parseAmountToBaseUnits, formatBaseUnitsToDecimal } from '../../src/utils/money.js';

describe('money utilities (BigInt asset base units)', () => {
  it('parses integer and decimal amounts without floating-point drift', () => {
    expect(parseAmountToBaseUnits('0.1')).toBe(1_000_000n);
  });

  it('rejects precision beyond 7 decimal places and invalid formats', () => {
    expect(() => parseAmountToBaseUnits('1.12345678')).toThrow(/maximum precision/i);
  });
});
```

**Backend Integration Test Pattern (`backend/tests/integration/auth-workspace.test.ts`, `payments-security.test.ts`):**
- Instantiate the Express app directly via `const app = createApp();` (no listening socket required with Supertest).
- Namespace test data per suite with `const runId = crypto.randomUUID().slice(0, 8);` and email suffixes (`alice-${runId}@orbitops.test`) to avoid unique-constraint collisions against PostgreSQL.
- Track created IDs in `createdUserIds: string[]` and `createdWorkspaceIds: string[]`, then delete records in strict foreign-key order inside `afterAll` (and remove uploaded directories via `fs.rm(path.resolve(env.UPLOAD_DIR, wsId), { recursive: true, force: true })` in `backend/tests/integration/invoice-extraction.test.ts`).
- Define local minimal interfaces (`ApiSuccess<T>`, `ApiFailure`, `AuthResponseData`) for typing Supertest `res.body` assertions under `strictTypeChecked`.
- Note: integration suites execute **sequential stateful scenarios** inside a single `describe` block (variables like `aliceToken`, `aliceWorkspaceId`, `ws1Id` are populated by earlier `it(...)` blocks and consumed by later ones). Running a single isolated `it` via `-t` inside stateful suites will fail.

**Python Test Pattern (`ai-service/tests/test_extraction.py`):**
- Use plain `def test_*() -> None:` functions creating isolated FastAPI apps via `create_ai_app(settings_override=..., provider_override=...)` and wrapping with `TestClient(app)`.
- Assert status codes and structured error payloads (`assert res.status_code == 504`, `assert res.json()["error"]["code"] == "AI_PROVIDER_TIMEOUT"`).

## Mocking

**Framework:** Vitest `vi.spyOn` / `vi.fn` (backend) and dependency/override injection (backend services & FastAPI).

**Patterns:**
1. **Database health mocking (`backend/tests/integration/health.test.ts`):**
   ```ts
   const spy = vi.spyOn(prisma, '$queryRaw').mockResolvedValueOnce([1]);
   const res = await request(app).get('/api/health');
   expect(spy).toHaveBeenCalledTimes(1);
   ```
   `clearMocks: true` in `backend/vitest.config.ts` resets spy call history between tests.

2. **Middleware mocking (`backend/tests/unit/auth-security.test.ts`):**
   ```ts
   const nextDeny = vi.fn<(err?: unknown) => void>();
   const fakeRes = null as unknown as Response;
   const deniedReq = { workspace: { id: 'w1', name: 'Ops', role: WorkspaceRole.VIEWER } } as unknown as Request;
   middleware(deniedReq, fakeRes, nextDeny);
   expect(nextDeny.mock.calls[0]?.[0]).toBeInstanceOf(ForbiddenError);
   ```

3. **Real ephemeral HTTP server for upstream client testing (`backend/tests/unit/ai-extraction.test.ts`):**
   - Spins up `http.createServer(...)` bound to `127.0.0.1` port `0` to verify `X-Internal-Service-Key` forwarding, timeouts, malformed JSON, and unreachable upstream mapping in `FastApiAIProvider`, closing the server in `afterEach`.

4. **Typed interface fakes for Stellar gateway (`backend/tests/integration/payments-security.test.ts`):**
   - `makeFakeGateway(options)` returns a full `StellarGateway` object returning `Promise.resolve(...)` snapshots for source/destination accounts, suggested fees, submit outcomes, and ledger verification results. This avoids mutating globals while testing real PostgreSQL transactions, state machines, and anti-tamper logic.

5. **FastAPI factory overrides (`ai-service/tests/test_extraction.py`):**
   ```python
   class HangingProvider(AIProvider):
       async def extract_invoice_fields(self, raw_text: str) -> ProviderOutput:
           await asyncio.sleep(2.0)
           raise AssertionError("Should have timed out")

   settings = Settings(internal_service_secret=SECRET, extraction_timeout_seconds=1.0)
   app = create_ai_app(settings_override=settings, provider_override=HangingProvider())
   ```

**What to Mock:**
- External HTTP services (`FastApiAIProvider` upstream via local `http.createServer`).
- Live Stellar Horizon RPC calls in unit/integration suites (via `StellarGateway` fake).
- `$queryRaw` only in `backend/tests/integration/health.test.ts` to simulate DB up/down without dropping PostgreSQL.
- Hanging/malformed LLM providers in `ai-service` via `provider_override`.

**What NOT to Mock:**
- PostgreSQL / Prisma in integration tests (`auth-workspace`, `vendors-invoices`, `invoice-extraction`, `policies-approvals`, `payments-security`, `audit-receipts`) — these run against a real test database.
- Cryptographic signing/verification (`Keypair.random()`, Argon2id hashing, JWT signing, Ed25519 XDR verification).
- Zod schemas, Pydantic schemas, `BigInt` money math, and state machines.

## Fixtures and Factories

**Backend Test Data Builders:**
- `buildBaseInput(overrides)` in `backend/tests/unit/policy-engine.test.ts`: builds a complete valid `EvaluateInvoicePolicyInput` with `Partial<EvaluateInvoicePolicyInput>` overrides for boundary assertions.
- `makeMockMulterFile(overrides)` in `backend/tests/unit/vendor-invoice-security.test.ts`: constructs `Express.Multer.File` objects with real magic-byte buffers (`%PDF-1.4`, PNG/JPEG/WEBP headers).
- `makeFakeGateway(options)` in `backend/tests/integration/payments-security.test.ts`: builds configurable `StellarGateway` doubles.
- Generate fresh Stellar keys per suite with `Keypair.random()` — never commit static secret keys.
- Integration suites provision users, workspaces, memberships, policies, vendors, and invoices through the real HTTP API (`POST /api/auth/register`, `POST /api/workspaces/:id/members`, `PUT /api/policies`, etc.).

**Python Synthetic Document Generators (`ai-service/tests/test_extraction.py`):**
- `make_pdf_bytes(lines: list[str], pages: int = 1) -> bytes`: creates valid in-memory PDFs using PyMuPDF (`fitz.open()`).
- `make_png_bytes(width: int = 400, height: int = 200, text: str = "INVOICE #101") -> bytes`: creates valid in-memory PNGs using Pillow (`Image`, `ImageDraw`) to test image dimension/pixel limits.

## Stellar Testnet E2E Tests

- Configured separately in `backend/vitest.testnet.config.ts` (`testTimeout: 120_000`) and excluded from default `pnpm test`.
- Implemented in `backend/tests/e2e/stellar-testnet.test.ts`:
  1. **Always-on live Testnet smoke test** (`60_000` ms timeout): verifies official Circle Testnet `USDC` asset (`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`), funds two ephemeral `Keypair.random()` accounts via Horizon Friendbot (`https://horizon-testnet.stellar.org/friendbot`), submits a signed `ChangeTrust` op, verifies it on live Horizon, builds an unsigned USDC payment XDR, and asserts Horizon returns `REJECTED` when the source lacks USDC balance.
  2. **Conditionally executed full USDC settlement test** (`120_000` ms timeout, gated with `it.skipIf(!hasFundedTestnetUsdcSecret)`): checks `process.env['STELLAR_TESTNET_SOURCE_SECRET']` matches `/^S[A-Z2-7]{55}$/`. When set, provisions a PostgreSQL workspace/vendor/invoice/approval flow via Supertest, prepares payment XDR against live Testnet, signs locally (non-custodially), submits via `POST /api/payments/:id/submit`, verifies `SUBMITTED` before ledger verification, calls `GET /api/payments/:id/verify` to transition both `Payment` and `Invoice` to `CONFIRMED`, and independently cross-checks Horizon with `verifyConfirmedLedgerTransaction`.
- Note: `afterAll` in `stellar-testnet.test.ts` wraps deletes in `.catch(() => undefined)` so partial failures do not mask the original test error.

## Coverage & CI

**Coverage:**
- **None enforced.** Neither `@vitest/coverage-v8`/`istanbul` nor `pytest-cov` is installed, and no coverage scripts or thresholds exist in `backend/package.json` or `ai-service/pyproject.toml`.

**CI Pipeline:**
- **Not detected.** No `.github/` directory exists in the repository root.

## Test Types

**Unit Tests (`backend/tests/unit/`, `ai-service/tests/`):**
- Pure domain logic, config validation (`parseEnv`), exact `BigInt` math, Argon2id/JWT/RBAC middleware, file signature & path traversal guards, deterministic policy boundary tests (`+0.0000001` base-unit edge cases), Stellar XDR builder & anti-tamper verifier, audit query schemas & PDF receipt generation, FastAPI client HTTP error mapping.

**Integration Tests (`backend/tests/integration/`):**
- Express `createApp()` + Supertest + real PostgreSQL covering health/middleware, auth & multi-tenant workspace isolation, vendor/invoice CRUD & uploads, AI extraction lifecycle & prompt injection, policy versioning & concurrent approval workflows, payments security/concurrency/reconciliation worker, append-only audit trail + receipts + traceability chain, and OpenAPI 3.1 spec hardening (`openapi-hardening.test.ts` asserts every route is documented and no Stellar secret pattern `S[A-Z2-7]{55}` or env secret names leak into `/api/docs.json`).

**E2E Tests (`backend/tests/e2e/`):**
- Live Stellar Testnet Horizon integration only (`backend/tests/e2e/stellar-testnet.test.ts`). No browser/Playwright E2E tests exist for `frontend/`.

## Common Patterns

**Async & Error Code Testing:**
```ts
// Backend typed AppError code assertion (backend/tests/unit/auth-security.test.ts)
try {
  verifyAccessToken(expiredToken);
  expect.fail('Expected verifyAccessToken to throw');
} catch (err) {
  expect(err).toBeInstanceOf(UnauthorizedError);
  expect((err as UnauthorizedError).code).toBe('TOKEN_EXPIRED');
}
```
```ts
// Exact BigInt boundary testing (backend/tests/unit/policy-engine.test.ts)
const overMax = evaluateInvoicePolicyPure({
  ...base,
  invoice: { ...base.invoice, amountBaseUnits: parseAmountToBaseUnits('5000.0000001') },
});
expect(overMax.decision).toBe(PolicyDecision.BLOCKED);
expect(overMax.reasonCodes).toContain('EXCEEDS_MAX_SINGLE_PAYMENT_LIMIT');
```
```python
# Python strict float rejection & validation (ai-service/tests/test_extraction.py)
with pytest.raises(ValueError):
    parse_exact_decimal_string(12.34)  # raw float forbidden
with pytest.raises(ValueError):
    parse_exact_decimal_string("1.12345678")  # > 7 decimals forbidden
```

**Security Regression Assertions:**
- Verify password hashes start with `$argon2id$` and `passwordHash` is omitted from API responses (`backend/tests/integration/auth-workspace.test.ts`).
- Verify `x-powered-by` header is absent and `x-content-type-options: nosniff` is set (`backend/tests/integration/openapi-hardening.test.ts`).
- Verify prompt injection payloads produce `PROMPT_INJECTION_DETECTED` warnings in both `ai-service` and `backend`.
- Verify unconfirmed payments never resolve to `CONFIRMED` on receipt generation (`backend/tests/unit/audit-receipts.test.ts`).

---

*Testing analysis: 2026-12-22*
