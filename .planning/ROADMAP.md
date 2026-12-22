# OrbitOps — Implementation Roadmap

## Milestone Sequence & Dependencies

1. **Milestone 1: Backend Foundation** (Depends on: Environment & PostgreSQL verification)
   - Initialize `backend/` with `pnpm`, TypeScript strict mode, ESLint, Prettier, Express app shell, Zod env validation, structured logger, error middleware, Prisma + PostgreSQL schema & initial migration, `GET /api/health`.
2. **Milestone 2: Authentication & Workspace** (Depends on: M1)
   - User registration/login, Argon2 password hashing, JWT auth middleware, workspace membership & RBAC middleware (`ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`), `GET /api/auth/me`, workspace creation/listing.
3. **Milestone 3: Vendor & Invoice Modules** (Depends on: M2)
   - Vendor CRUD + Stellar public key validation + approval toggle, Invoice CRUD + manual entry, secure private file upload (MIME/ext/size checks), deterministic SHA-256 `invoiceFingerprint` duplicate detection.
4. **Milestone 4: AI Extraction & Document Parsing** (Depends on: M3)
   - Provider-independent `AIProvider`, PDF text extraction + OCR fallback, prompt-injection-hardened extraction prompt, Zod output validation, `POST /api/invoices/:id/extract`, manual correction fallback.
5. **Milestone 5: Policy Engine & Approval Workflow** (Depends on: M3, M4)
   - Deterministic policy engine (`BigInt` stroops), invoice state machine enforcement, `POST /api/invoices/:id/evaluate`, `POST /api/invoices/:id/submit`, `GET /api/approvals/pending`, `POST /api/approvals/:id/approve|reject` with no-self-approval guard.
6. **Milestone 6: Stellar Payment Integration** (Depends on: M5)
   - Stellar Testnet RPC + Horizon client, USDC asset & trustline checks, `POST /api/payments/:invoiceId/prepare` (idempotent unsigned XDR), `POST /api/payments/:paymentId/submit` (anti-tamper XDR validation + network submit), `GET /api/payments/:id/verify`, background confirmation job.
7. **Milestone 7: Audit Trail & Receipts** (Depends on: M2–M6)
   - Append-only `AuditEvent` emission across every critical lifecycle event, `GET /api/audit`, structured payment receipt generation and payment history endpoints.
8. **Milestone 8: Testing, Security Review & Documentation** (Depends on: M7) — **Completed**
   - Comprehensive unit, integration, and Testnet verification tests; OpenAPI 3.1 specification (`/api/docs.json`) & Swagger UI (`/api/docs`); security/reliability hardening; 7-document `docs/handover/` package & `backend/README.md`.
9. **Phase 09: Frontend & End-to-End System Integration** (Depends on: M8 + merged `frontend/`) — **Verified**
   - Codebase map created in `.planning/codebase/`; spec & plan in `.planning/phases/09-system-integration/`.
   - Wave 1: CORS `exposedHeaders`, vendor wallet search, `InvoiceDto` policy metadata (+ `invoice-history.service.ts` sync), `GET /evaluation` `200 null` contract, `Idempotency-Key` mismatch check, optimistic-locking guards on extraction & payment invoice sync, OpenAPI fixes & conformance assertions.
   - Wave 2: Freighter contract alignment (`GET /api/stellar/config`, `TESTNET` & StrKey checks, `expiresAt` guard, single-prompt signing, `accountCheck.ready` gate), consolidated payment polling, stable prepare idempotency keys, global `401` handler, and targeted UI fixes (`WorkspacesPage`, `AuditTrailPage`, `DashboardPage`, `InvoiceReviewPage`, `SettingsPage`, `InvoiceIntakePage`).
   - Wave 3: Full verification green — `backend/` `tsc`/`eslint`/`build` + **16/16 Vitest files (71/71 tests)** on PostgreSQL 18 `orbitops_test`, `frontend/` `tsc --noEmit` + `vite build`, `ai-service/` `pytest` (**5/5**).
