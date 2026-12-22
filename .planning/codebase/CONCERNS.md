---
last_mapped_commit: 3a0103384a55246bc4b621a02ae808017489a454
last_mapped_at: 2026-12-22
---
# Codebase Concerns

**Analysis Date:** 2026-12-22

## Tech Debt

**Frontend–Backend & OpenAPI Contract Drift:**
- Issue: Several contracts diverge across `frontend/src/types/api.ts`, `frontend/src/lib/api.ts`, `backend/src/docs/openapi.*.ts`, and actual backend handlers/services:
  - **Missing CORS `exposedHeaders`:** `backend/src/app.ts:29-33` configures `cors({ origin: env.FRONTEND_ORIGIN, credentials: true })` without `exposedHeaders`. Cross-origin requests from Vite (`http://localhost:5173`) to Express (`http://localhost:4000`) block `res.headers.get('content-disposition')` (`frontend/src/lib/api.ts:228`) and `res.headers.get('x-request-id')` (`frontend/src/lib/api.ts:136`), breaking server-provided receipt PDF/document download filenames and fallback request correlation IDs.
  - **`GET /api/invoices/:id/evaluation` 404 vs `null`:** Backend throws `NotFoundError` (`404`, `EVALUATION_NOT_FOUND`) in `backend/src/modules/policies/policies.service.ts:475-478` when an invoice has never been evaluated, while `frontend/src/lib/api.ts:369-370` types the response as `PolicyEvaluation | null`. `frontend/src/pages/InvoiceReviewPage.tsx:131-136` calls it unconditionally on every un-evaluated invoice, causing expected 404 network noise and swallowing real `403`/`500` errors behind `!evaluation`.
  - **Unused `Idempotency-Key` headers:** `frontend/src/lib/api.ts:374,392,398,436` sends `Idempotency-Key` on `POST /api/invoices/:id/submit`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/reject`, and `POST /api/payments/:paymentId/submit`, but only `extractInvoiceHandler` (`backend/src/modules/invoices/invoices.controller.ts:113`) and `preparePaymentHandler` (`backend/src/modules/payments/payments.controller.ts:44`) read the header. Additionally, `preparePaymentHandler` prefers `body.idempotencyKey ?? normalizedHeaderKey` without rejecting header/body mismatches (unlike `extractInvoiceHandler` at `backend/src/modules/invoices/invoices.controller.ts:117-122`).
  - **Fresh UUID idempotency keys defeat client retries:** `frontend/src/lib/api.ts:357,426` generates a new random UUID (`createIdempotencyKey(...)`) per invocation when callers omit a key, and `frontend/src/pages/InvoiceReviewPage.tsx:368` does not pass a stable key to `api.payments.prepare(...)`. Retrying a timed-out prepare request bypasses idempotent replay and can trigger `409 CONFLICTING_PAYMENT_EXISTS`.
  - **Vendor search mismatch:** `frontend/src/pages/VendorsPage.tsx:134` advertises `"Search vendor name or wallet..."`, but `listVendors` (`backend/src/modules/vendors/vendors.service.ts:45-50`) filters only `name` and `email` — searching by Stellar `walletAddress` returns zero results against the live backend.
  - **OpenAPI schema drift:** `backend/src/docs/openapi.schemas.ts:137` documents `workspaceName` on `AuthSuccessData.workspaces[]`, whereas `backend/src/modules/auth/auth.service.ts:21-26,169,221` actually returns `name` (plus `joinedAt`, `tokenType: 'Bearer'`, and `user.updatedAt`). `backend/src/docs/openapi.paths.ts:271,295` documents `409 Conflict` for last-admin protection on member `PATCH`/`DELETE`, whereas `backend/src/modules/workspaces/workspaces.service.ts:268,321` throws `BadRequestError` (`400`, `LAST_ADMIN_REQUIRED`).
  - **Policy status omitted from invoice list DTO:** `InvoiceDto` in `backend/src/modules/invoices/invoices.service.ts:64-101` omits `policyStatus` and `policyReason` (only `GET /api/invoices/:id/history` includes them in `backend/src/modules/invoices/invoice-history.service.ts`). As a result, `getPolicyCheckBadge` (`frontend/src/pages/DashboardPage.tsx:33-41`) infers `'PASSED'` purely from `inv.status` and `inv.vendor?.isApproved`, which can misrepresent actual policy evaluation state.
  - **GET endpoints with database write side effects:** `GET /api/payments/:paymentId/receipt` (`backend/src/modules/receipts/receipts.service.ts`) persists/updates `PaymentReceipt` rows and writes `PAYMENT_RECEIPT_GENERATED` audit events; `GET /api/payments/:id/verify` (`backend/src/modules/payments/payments.service.ts`) mutates `Payment`, `Invoice`, and `AuditEvent` records on a GET route.
- Files: `backend/src/app.ts`, `frontend/src/lib/api.ts`, `frontend/src/types/api.ts`, `backend/src/docs/openapi.paths.ts`, `backend/src/docs/openapi.schemas.ts`, `backend/src/modules/policies/policies.service.ts`, `backend/src/modules/vendors/vendors.service.ts`, `backend/src/modules/workspaces/workspaces.service.ts`, `backend/src/modules/auth/auth.service.ts`, `backend/src/modules/invoices/invoices.service.ts`, `backend/src/modules/receipts/receipts.service.ts`
- Impact: Broken download filenames, spurious 404/403 console errors, non-functional wallet search, misleading dashboard badges, and OpenAPI docs that mislead integrators.
- Fix approach: Add `exposedHeaders: ['X-Request-Id', 'Content-Disposition']` in `backend/src/app.ts`; align `openapi.schemas.ts`/`openapi.paths.ts` with service DTOs and status codes (add an OpenAPI contract test checking response bodies, not just status codes); add `walletAddress` to `listVendors` OR filter; include `policyStatus`/`policyReason` on `InvoiceDto`; return `200 { success: true, data: null }` or handle 404 explicitly on `/api/invoices/:id/evaluation`; persist stable idempotency keys per user attempt in the frontend.

**Freighter Contract Drift (`FREIGHTER-INTEGRATION-CONTRACT.md` vs `frontend/src/lib/freighter.ts`):**
- Issue: `frontend/src/lib/freighter.ts` hardcodes `EXPECTED_TESTNET_PASSPHRASE` instead of validating against canonical config returned by `GET /api/stellar/config` (Contract Step 1 & Step 5). `connectFreighterWallet()` checks `networkPassphrase` but omits verifying `netRes.network === 'TESTNET'` and `isValidStellarPublicKey(access.address)` (Contract Step 2). `PaymentExecutionPage.tsx:172-182` invokes `connectFreighterWallet()` and immediately calls `signPreparedXdrWithFreighter()`, triggering duplicate `isConnected()`, `requestAccess()`, and `getNetworkDetails()` extension prompts, and never checks `payment.expiresAt` client-side before asking the user to sign. `InvoiceReviewPage.tsx:1275` enables "Generate Unsigned XDR" before running `POST /api/stellar/accounts/check` or even when `accountCheck.ready === false` (Contract Step 3).
- Files: `frontend/src/lib/freighter.ts`, `frontend/src/pages/PaymentExecutionPage.tsx`, `frontend/src/pages/InvoiceReviewPage.tsx`, `.planning/FREIGHTER-INTEGRATION-CONTRACT.md`
- Impact: Extra Freighter popups, expired-transaction signing attempts, and users attempting payment preparation before resolving missing XLM/USDC trustlines.
- Fix approach: Fetch and cache `api.stellar.config()` for passphrase checks, validate `isStellarPublicKey` and `network === 'TESTNET'`, guard `payment.expiresAt` before calling `signTransaction`, and pass the already-verified wallet into a single-prompt signing helper.

**GSTIN Stored as Ad-Hoc String Inside `description`:**
- Issue: Neither Prisma nor backend DTOs have a dedicated `gstin` / tax ID column. `extractGstinFromText` and `mergeGstinIntoDescription` (`frontend/src/lib/format.ts:65-80`) parse and mutate the invoice `description` field with `| GSTIN: <value>` regexes.
- Files: `frontend/src/lib/format.ts`, `frontend/src/pages/InvoiceIntakePage.tsx`, `frontend/src/pages/InvoiceReviewPage.tsx`
- Impact: Descriptions containing `|` or `GSTIN:` text can be silently stripped or rewritten; GSTIN cannot be validated, searched, deduplicated, or extracted cleanly by `ai-service/`.
- Fix approach: Add an optional `vendorTaxId` / `gstin` column to `Invoice` (and `Vendor`) in `backend/prisma/schema.prisma`, update Zod schemas and AI extraction schemas, and remove the description-mutation hack.

**Stale Documentation Claiming No Frontend Exists:**
- Issue: `docs/handover/KNOWN_LIMITATIONS.md:15` and `.planning/FREIGHTER-INTEGRATION-CONTRACT.md:10` still state that no React frontend exists in the repository, contradicting the merged `frontend/` app.
- Files: `docs/handover/KNOWN_LIMITATIONS.md`, `.planning/FREIGHTER-INTEGRATION-CONTRACT.md`
- Impact: Onboarding engineers and automated planning agents receive inaccurate scope status.
- Fix approach: Update both documents to reflect the merged `frontend/` application and record verified vs unverified browser/Freighter E2E status.

**Static Import of 1,903-Line Mock Module (`demoData.ts`):**
- Issue: `frontend/src/lib/api.ts:34` statically imports `demoApi` from `frontend/src/lib/demoData.ts` (1,903 lines) regardless of `VITE_DEMO_MODE`.
- Files: `frontend/src/lib/api.ts`, `frontend/src/lib/demoData.ts`
- Impact: Inflates production bundle/parse cost and keeps mock state code coupled to the real API client surface.
- Fix approach: Gate `demoData.ts` behind a dynamic `import()` or Vite build alias when `VITE_DEMO_MODE=true`.

**Inconsistent Authorization Pattern Across Backend Routes:**
- Issue: Most routers enforce roles via `requireWorkspace([...])` middleware (`policies.routes.ts`, `vendors.routes.ts`, `invoices.routes.ts`, `audit.routes.ts`), whereas `backend/src/modules/approvals/approvals.routes.ts:43-55` and `backend/src/modules/payments/payments.routes.ts:65-77` omit middleware role lists and delegate role checks to service code (`ALLOWED_APPROVAL_ROLES`, `ALLOWED_PAYMENT_ROLES`) so unauthorized attempts write audit events.
- Files: `backend/src/modules/approvals/approvals.routes.ts`, `backend/src/modules/payments/payments.routes.ts`
- Impact: Intentional for audit logging, but easy for contributors to break if assuming route-level guards exist.
- Fix approach: Either enforce a declarative audit-aware role middleware helper across routers or document the pattern explicitly in `backend/src/middleware/role.middleware.ts`.

**Oversized Source Files:**
- Issue: Core UI and service modules exceed maintainable single-responsibility thresholds: `frontend/src/lib/demoData.ts` (1,903 lines), `frontend/src/pages/InvoiceReviewPage.tsx` (1,286 lines), `backend/src/docs/openapi.paths.ts` (1,174 lines), `backend/src/modules/payments/payments.service.ts` (1,113 lines), `backend/src/modules/approvals/approvals.service.ts` (911 lines), and `frontend/src/pages/PaymentExecutionPage.tsx` (799 lines).
- Files: Listed above.
- Impact: Harder code review, higher merge-conflict risk, and intertwined UI/business logic.
- Fix approach: Split `InvoiceReviewPage.tsx` into document preview, verification form, policy panel, and payment modal components; split `payments.service.ts` into prepare, submit, verify, and reconciliation modules; split `openapi.paths.ts` by domain tag.

## Known Bugs

**Stale Closure Breaks Workspace Switch After Creating New Workspace:**
- Symptoms: After creating a new workspace on `/workspaces`, users with existing workspaces are bounced back to `/workspaces` instead of entering the newly created workspace.
- Files: `frontend/src/pages/WorkspacesPage.tsx:36-37`, `frontend/src/context/AuthContext.tsx:195-203`
- Trigger: Click **New Workspace**, submit a valid name. `createMutation.onSuccess` calls `await refreshSession(); selectWorkspace(created.id);`. `selectWorkspace` reads `workspaces` from the pre-render closure, where `created.id` does not yet exist, so `workspaces.find(...)` returns `undefined` and silently returns early.
- Workaround: Click the newly created workspace card manually after redirect. Fix by passing the freshly returned workspace list or updating `activeWorkspaceId`/localStorage directly in `createWorkspace` flow (or returning normalized workspaces from `refreshSession`).

**Polling Exhausts Backend Rate Limiter (`429 RATE_LIMIT_EXCEEDED`):**
- Symptoms: Staying on `/payments/:id` while a payment is `SUBMITTED` or `RECONCILIATION_REQUIRED` triggers `429` errors after ~10 minutes.
- Files: `frontend/src/pages/PaymentExecutionPage.tsx:92-112`, `backend/src/middleware/rate-limit.middleware.ts:4-15`
- Trigger: Open a `SUBMITTED` payment. `paymentQuery` polls `GET /api/payments/:id` every 4s (15 req/min) AND `verifyQuery` polls `GET /api/payments/:id/verify` every 4.5s (13.3 req/min) = ~28.3 req/min (~425 req/15 min), exceeding `apiRateLimiter`'s 300 req/15 min global cap before counting dashboard/health/search traffic.
- Workaround: Manually refresh after cooldown. Fix by removing redundant `paymentQuery` polling when `verifyQuery` is active (sync returned `res.payment` directly via `queryClient.setQueryData`), using backoff/bounded poll attempts matching `txTimeoutSeconds`, and applying a dedicated limiter or exempting status reads appropriately.

**Concurrent Edit Overwritten by Slow AI Extraction:**
- Symptoms: Manual invoice edits saved while an AI/OCR extraction is running (up to 45s timeout) are silently overwritten when extraction finishes.
- Files: `backend/src/modules/invoices/invoice-extraction.service.ts:405`
- Trigger: Start `POST /api/invoices/:id/extract` against a slow `ai-service`, then `PATCH /api/invoices/:id` before extraction returns. `tx.invoice.update` does not include `version` in its `where` clause (unlike `evaluateInvoiceByPolicy` and `submitInvoiceForApproval`).
- Workaround: Wait for extraction to complete before editing. Fix by switching to `updateMany` guarded by `version: existing.version` and throwing `409 Conflict` if modified concurrently.

**Missing `version`/`status` Guard on Invoice Updates During Payment Lifecycle:**
- Symptoms: Concurrent transitions could overwrite invoice state during payment submission/confirmation.
- Files: `backend/src/modules/payments/payments.service.ts:701,734,792,829,916,967,1020,1084`
- Trigger: Several `tx.invoice.updateMany({ where: { id: payment.invoiceId, workspaceId }, ... })` calls omit expected `status` and `version` guards (only `prepareInvoicePayment` at line 401 and the `REJECTED` revert at line 734 guard status).
- Workaround: None; rely on payment-row `version` lock. Fix by adding expected `status` (and checking `count === 1`) in each invoice transition.

**`AuditTrailPage` Fires Guaranteed 403 Requests for `REQUESTER`/`VIEWER`:**
- Symptoms: Non-admin/non-approver users navigating to `/audit` trigger a `403 INSUFFICIENT_ROLE` API request and see an error banner instead of the role restriction notice (`!hasRoleAccess && !auditQuery.isError`).
- Files: `frontend/src/pages/AuditTrailPage.tsx:27,44,61`
- Trigger: Log in as `REQUESTER` or `VIEWER` and open `/audit`. `auditQuery` sets `enabled: Boolean(activeWorkspace)` without checking `hasRoleAccess`.
- Workaround: None. Fix by setting `enabled: Boolean(activeWorkspace) && hasRoleAccess`.

**`InvoiceReviewPage` UX & State Bugs:**
- Symptoms:
  - Button label at `frontend/src/pages/InvoiceReviewPage.tsx:1104` reads **"Approve & Prepare XDR"**, but `approveMutation` only calls `api.approvals.approve(...)` and does not open the Prepare XDR modal.
  - Line `787` renders a `"Whitelisted"` badge next to the **Invoice Number** label instead of Vendor Name/Matched Vendor Record.
  - `docUrl` effect at `frontend/src/pages/InvoiceReviewPage.tsx:199` depends on `[invoice?.id, invoice?.hasDocument, invoice?.fileOriginalName]`; re-uploading a file with the same filename does not refresh the document preview.
  - No `currency` input exists in the review form (only `assetCode`), even though `currency` state exists at line `89` and is sent on save.
- Files: `frontend/src/pages/InvoiceReviewPage.tsx`
- Trigger: Inspect/approve an invoice, or replace an uploaded document with the same filename.
- Workaround: Reload page after same-name re-upload; click **Prepare Stellar XDR** separately after approving.

**`SettingsPage` Shares One `actionError` Between Page & Modal:**
- Symptoms: Invite-member validation or API errors render simultaneously in both the main Settings banner and the open Add Member modal.
- Files: `frontend/src/pages/SettingsPage.tsx:30,126,331,335`
- Trigger: Open **Add Member** modal and submit an invalid/existing email.
- Workaround: Dismiss modal. Fix by keeping separate `inviteError` state cleared on modal open/close.

**Upload Flow Silently Swallows AI Extraction Errors & Hardcodes `USD`/`USDC`:**
- Symptoms: In upload mode, `InvoiceIntakePage.tsx:107-115` hardcodes `currency: 'USD', assetCode: 'USDC'` (failing policy checks if workspace restricts `allowedCurrencies` differently) and swallows any extraction error in an empty `catch {}`.
- Files: `frontend/src/pages/InvoiceIntakePage.tsx:107-115`
- Trigger: Upload an invoice when `ai-service` returns `502`/`504` or when workspace disallows `USD`.
- Workaround: Check the warning banner after navigation to `/invoices/:id`. Fix by surfacing a toast/notice or query param when extraction fails on intake and letting users pick currency/asset or read policy defaults.

**Dashboard Hardcodes `USDC` Label on Summed Confirmed Payments:**
- Symptoms: `DashboardPage.tsx:100,266,411` sums all confirmed payment amounts across rows without grouping by `asset` and unconditionally renders `USDC`.
- Files: `frontend/src/pages/DashboardPage.tsx`
- Trigger: If any non-USDC asset payment exists in the workspace, totals are mislabeled and mixed.
- Workaround: Backend currently restricts payments to `USDC` (`backend/src/modules/payments/payments.service.ts`), so impact is latent until multi-asset support is added.

## Security Considerations

**JWT Stored in `localStorage` Without Revocation or Global 401 Handler:**
- Risk: `frontend/src/lib/session.ts:3` stores the Bearer JWT in `window.localStorage` under `orbitops.accessToken`. Any XSS vulnerability can exfiltrate the token. Backend has no logout/revocation endpoint or refresh token rotation (`backend/src/modules/auth/auth.routes.ts`); tokens remain valid for `JWT_EXPIRES_IN` (`1d` default). Mid-session expiry leaves users stuck on failed queries because `frontend/src/lib/api.ts` has no global 401 interceptor (`AuthContext.tsx` only checks `/api/auth/me` on mount).
- Files: `frontend/src/lib/session.ts`, `frontend/src/lib/api.ts`, `frontend/src/context/AuthContext.tsx`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/utils/jwt.ts`
- Current mitigation: Helmet headers on backend; short-ish default `1d` expiry; HS256 issuer & algorithm pinning in `backend/src/utils/jwt.ts`.
- Recommendations: Migrate to `HttpOnly; SameSite=Lax; Secure` cookies (or short-lived access tokens + rotating refresh tokens with server-side revocation table) and handle `401` globally in `api.ts` to clear session and redirect to `/login`.

**Symmetric HS256 JWT Secret Without Rotation:**
- Risk: Compromise of `JWT_SECRET` allows minting tokens for any user; rotation immediately invalidates all active sessions because no `kid`/multi-key verification exists.
- Files: `backend/src/config/env.ts`, `backend/src/utils/jwt.ts`
- Current mitigation: Startup Zod enforces `JWT_SECRET.length >= 32`.
- Recommendations: Support asymmetric signing (`RS256`/`EdDSA`) or key-ID (`kid`) rotation before production deployment.

**Single-Origin CORS & Unauthenticated Swagger/Health Exposure:**
- Risk: `backend/src/app.ts:29-33` accepts only one `FRONTEND_ORIGIN` string and omits `exposedHeaders`. `/api/docs` and `/api/docs.json` are unauthenticated even in production (`backend/src/app.ts:66-67`), and `backend/src/docs/openapi.ts:57-62` relaxes CSP to `'unsafe-inline'` for Swagger UI. `/api/health` publicly exposes `environment` and `uptimeSeconds` (`backend/src/modules/health/health.controller.ts`).
- Files: `backend/src/app.ts`, `backend/src/docs/openapi.ts`, `backend/src/modules/health/health.controller.ts`
- Current mitigation: Relaxed CSP is scoped strictly to `/api/docs`; database error details are hidden in `production`.
- Recommendations: Gate `/api/docs` behind auth or disable in production; add `exposedHeaders: ['X-Request-Id', 'Content-Disposition']`; strip `environment` from public health payload in production.

**Plaintext Internal AI Service Default & Static Shared Secret:**
- Risk: `backend/src/config/env.ts` defaults `AI_SERVICE_URL` to `http://127.0.0.1:8000` and authenticates via static `X-Internal-Service-Key` (`backend/src/services/ai/fastapi-ai.client.ts:42`). Safe on loopback, unsafe over untrusted networks without TLS/mTLS.
- Files: `backend/src/config/env.ts`, `backend/src/services/ai/fastapi-ai.client.ts`, `ai-service/app/security.py`
- Current mitigation: Constant-time `hmac.compare_digest` check in `ai-service/app/security.py` and 32-char minimum secret when `AI_DRIVER=fastapi`.
- Recommendations: Enforce HTTPS when `AI_SERVICE_URL` is non-loopback in production.

**External Google Fonts Loaded Without Subresource Integrity:**
- Risk: `frontend/index.html:8-13` loads fonts from `fonts.googleapis.com` / `fonts.gstatic.com` without self-hosting or strict CSP, leaking visitor IP/referrer metadata to third parties and failing in air-gapped environments.
- Files: `frontend/index.html`
- Current mitigation: None.
- Recommendations: Self-host `Inter` and `JetBrains Mono` (e.g., via `@fontsource/*`) and add a strict frontend CSP.

## Performance Bottlenecks

**Un-Debounced Filter Inputs Hammer Rate-Limited Endpoints:**
- Problem: Typing in the action filter on `AuditTrailPage.tsx:76-78` or search box on `VendorsPage.tsx:130-135` fires a fresh backend query on every single keystroke.
- Files: `frontend/src/pages/AuditTrailPage.tsx`, `frontend/src/pages/VendorsPage.tsx`
- Cause: Raw controlled input value is embedded directly in React Query `queryKey` without debouncing.
- Improvement path: Debounce text filter values by ~250–300ms before passing them to `useQuery`.

**Parallel Over-Fetching & Continuous Polling:**
- Problem: `DashboardPage.tsx` polls invoices + payments every 30s, `PaymentsListPage.tsx` polls every 15s, `AppShell.tsx` polls `/api/health` every 60s, and `PaymentExecutionPage.tsx` polls both `/api/payments/:id` (4s) and `/api/payments/:id/verify` (4.5s) simultaneously. `InvoiceReviewPage.tsx` fires 6 parallel API calls on mount plus a blob fetch for the document.
- Files: `frontend/src/pages/DashboardPage.tsx`, `frontend/src/pages/PaymentsListPage.tsx`, `frontend/src/components/AppShell.tsx`, `frontend/src/pages/PaymentExecutionPage.tsx`, `frontend/src/pages/InvoiceReviewPage.tsx`
- Cause: Independent React Query intervals with no shared coordination or backoff.
- Improvement path: Consolidate `paymentQuery` + `verifyQuery` polling, disable polling on hidden tabs (default in RQ v5 unless overridden), and hydrate `verify` responses directly into the `payment` cache entry.

**No Pagination on Core List Endpoints:**
- Problem: `GET /api/vendors`, `GET /api/invoices`, `GET /api/approvals/*`, `GET /api/payments`, and `GET /api/workspaces` return up to `200` full records with no pagination metadata (`total`, `nextCursor`, `hasMore`).
- Files: `backend/src/modules/invoices/invoices.service.ts`, `backend/src/modules/vendors/vendors.service.ts`, `backend/src/modules/payments/payments.service.ts`, `backend/src/modules/approvals/approvals.service.ts`, `backend/src/modules/workspaces/workspaces.service.ts`
- Cause: MVP `take: 200` cap documented in `docs/handover/KNOWN_LIMITATIONS.md:21`.
- Improvement path: Add cursor/page pagination plus a dedicated backend KPI aggregation endpoint for `DashboardPage`.

## Fragile Areas

**`RECONCILIATION_REQUIRED` Has No Admin Resolution Path:**
- Files: `backend/src/modules/payments/payments.service.ts:817,1005-1028`, `backend/src/modules/payments/payment-state-machine.ts`
- Why fragile: If a Stellar submission times out and `ledgerTx.found` remains `false` (or an on-chain mismatch occurs), the payment and invoice stay locked in `RECONCILIATION_REQUIRED` indefinitely. Because `prepareInvoicePayment` blocks new payments while any payment is in `RECONCILIATION_REQUIRED` (`payments.service.ts:281`), the invoice cannot be retried or closed via the API.
- Safe modification: Do not relax state-machine guards to allow blind re-submission (double-spend risk). Add an explicit ADMIN-only reconciliation endpoint backed by fresh Horizon lookup and mandatory audit reason.
- Test coverage: Ambiguous submission/mismatch paths are mocked in `backend/tests/integration/payments-security.test.ts`, with no manual-resolution workflow test.

**PDF Preview & Zoom on `InvoiceReviewPage`:**
- Files: `frontend/src/pages/InvoiceReviewPage.tsx:570-592`
- Why fragile: Renders authenticated invoice PDFs via `<iframe src={blobUrl}>` and scales with CSS `transform: scale(...)` without resizing layout container, causing clipping/scroll issues and failing on browsers without inline PDF rendering or strict `frame-src` CSP.
- Safe modification: Keep authenticated `fetchDocument` blob retrieval (never expose public file URLs), and consider `pdf.js` canvas rendering or a fallback download card.
- Test coverage: No frontend tests exist.

**Payment-Invoice Multi-Row State Sync:**
- Files: `backend/src/modules/payments/payments.service.ts`, `backend/src/modules/invoices/invoice-state-machine.ts`, `backend/src/modules/payments/payment-state-machine.ts`
- Why fragile: Two independent state machines (`PaymentStatus` and `InvoiceStatus`) are kept in sync manually across ~8 transaction sites, several without `version`/`status` guards on `Invoice`.
- Safe modification: Extract a single transactional transition helper enforcing both `Payment.version` and `Invoice.status`/`version` checks.
- Test coverage: Well covered for happy/security paths in `backend/tests/integration/payments-security.test.ts`, but race tests on invoice edits during payment confirmation are absent.

## Scaling Limits

**Local Filesystem Upload Storage (`STORAGE_DRIVER=local`):**
- Current capacity: Single-host disk under `UPLOAD_DIR` (`backend/src/services/storage/local-storage.service.ts`).
- Limit: Multi-replica backend deployments cannot share uploaded invoice PDFs/images, and container restarts without persistent volumes lose documents.
- Scaling path: Implement an S3-compatible private object store adapter behind a `StorageDriver` interface (see `docs/handover/KNOWN_LIMITATIONS.md:18`).

**In-Memory Rate Limiter & Confirmation Worker:**
- Current capacity: Single Node.js process (`express-rate-limit` default memory store in `backend/src/middleware/rate-limit.middleware.ts`; `PaymentConfirmationWorker` in-memory `attemptsByPaymentId` Map in `backend/src/jobs/payment-confirmation.job.ts`).
- Limit: Horizontal scaling multiplies rate-limit budgets by replica count and causes duplicate Horizon polling across replicas; worker retry counters reset on restart.
- Scaling path: Move rate limiting to Redis and run `PaymentConfirmationWorker` on a single dedicated worker replica or distributed lock/queue.

**200-Row Hard Cap on List Endpoints:**
- Current capacity: 200 records per workspace per endpoint (`invoices`, `vendors`, `payments`, `approvals`, `workspaces`).
- Limit: Above 200 invoices or payments, KPI sums (`DashboardPage.tsx`), global search (`GlobalSearchModal.tsx`), and CSV exports silently drop older records.
- Scaling path: Implement paginated list queries and server-side summary/search endpoints.

## Dependencies at Risk

**Backend Upstream Security Advisories (`pnpm audit --prod`):**
- Risk: As documented in `docs/handover/KNOWN_LIMITATIONS.md:25`, `backend/` carries 9 upstream `high` advisories across 4 transitive/major-pinned packages: `toml <=5.0.0` (via `@stellar/stellar-sdk@13.3.0`), `effect <=3.22.0` (via `prisma@6.19.3`), `zod@3.25.76 <4.6.6`, and `deepmerge-ts <8.0.0`.
- Impact: Scanner/compliance failures and latent upstream vulnerabilities (mitigated currently by strict `1mb` JSON limits and avoiding untrusted TOML parsing).
- Migration plan: Plan controlled major upgrades to `zod@4`, `prisma@7`, and `@stellar/stellar-sdk@14+` with full integration test verification.

**Mixed Package Managers Across Monorepo:**
- Risk: `backend/` uses `pnpm` (`backend/pnpm-lock.yaml`, `packageManager: "pnpm@10.6.5"`) while `frontend/` uses `npm` (`frontend/package-lock.json`).
- Impact: Inconsistent tooling, duplicate dependency caches, and CI drift.
- Migration plan: Standardize on `pnpm` across `frontend/` and `backend/` (or root workspace) with shared lockfile conventions.

**Python 3.14 OCR Fallback:**
- Risk: Native `paddlepaddle` wheels are unavailable for Python 3.14 (`docs/handover/KNOWN_LIMITATIONS.md:24`), causing `ai-service/` to fall back to `rapidocr-onnxruntime`.
- Impact: OCR accuracy and latency may differ between dev/prod Python versions.
- Migration plan: Pin the `ai-service/` runtime container to Python 3.12 if native `PaddleOCR` parity is required.

**Stellar Testnet Lock-In (Intentional Guardrail):**
- Risk: `backend/src/config/env.ts` strictly enforces `STELLAR_NETWORK=testnet` and `STELLAR_NETWORK_PASSPHRASE='Test SDF Network ; September 2015'`.
- Impact: Cannot execute Mainnet USDC payouts until a dedicated compliance/key/monitoring milestone relaxes this guard intentionally.
- Migration plan: Keep locked for Testnet demos; gate Mainnet behind a separate security sign-off checklist.

## Missing Critical Features

**No Password Reset / Email Verification / User-Invite Onboarding:**
- Problem: `backend/src/modules/workspaces/workspaces.service.ts:195-199` can only add *already-registered* users by email (`USER_NOT_FOUND` otherwise). There is no invite email/token flow, password reset, or server-side logout/session revocation endpoint.
- Blocks: Real multi-user team onboarding and compromised-session recovery.

**No Server-Side KPI, Search, or Export Endpoints:**
- Problem: Dashboard KPIs (`DashboardPage.tsx`), global search (`GlobalSearchModal.tsx`), and CSV exports operate entirely client-side over the capped `take: 200` list responses.
- Blocks: Accurate reporting and search for workspaces exceeding 200 invoices/payments.

**No Admin Reconciliation UI/Endpoint for Stuck Payments:**
- Problem: Payments in `RECONCILIATION_REQUIRED` have no admin resolution workflow (only read/verify polling).
- Blocks: Recovery from ambiguous Horizon timeouts or on-chain mismatches without direct database intervention.

## Test Coverage Gaps

**Zero Automated Tests, Linting, or Formatting in `frontend/`:**
- What's not tested: All 12 pages (`frontend/src/pages/*`), `AuthContext`, `api.ts` error/header/envelope parsing, `freighter.ts` wallet guards, `money.ts` exact decimal math, and `format.ts` helpers have zero unit, component, or E2E tests. `frontend/package.json` has no ESLint, Prettier, Vitest, or Playwright scripts.
- Files: `frontend/package.json`, `frontend/src/**`
- Risk: Regressions like the `WorkspacesPage` stale closure, `AuditTrailPage` 403 fetch, polling rate-limit exhaustion, and contract drift with `backend/` go undetected until manual click-testing.
- Priority: High

**Live Testnet USDC End-to-End Settlement Unverified:**
- What's not tested: The second E2E test in `backend/tests/e2e/stellar-testnet.test.ts` (real Circle Testnet USDC `prepare` → external wallet sign → `submit` → `verify` → PostgreSQL `CONFIRMED`) is skipped when no funded `STELLAR_TESTNET_SOURCE_SECRET` is configured (`docs/handover/KNOWN_LIMITATIONS.md:9`).
- Files: `backend/tests/e2e/stellar-testnet.test.ts`
- Risk: Real Horizon response shape quirks or Freighter v3 extension signing nuances are not verified in CI.
- Priority: High

**No OpenAPI Response-Body Schema Conformance Tests:**
- What's not tested: Backend integration tests do not assert actual JSON response payloads against `backend/src/docs/openapi.schemas.ts`, allowing drift such as `workspaceName` vs `name` and `409` vs `400` (`LAST_ADMIN_REQUIRED`).
- Files: `backend/tests/integration/openapi-hardening.test.ts`, `backend/src/docs/openapi.paths.ts`, `backend/src/docs/openapi.schemas.ts`
- Risk: Frontend and external integrators building from Swagger UI hit runtime mismatches.
- Priority: Medium

**No Concurrency Test for Slow AI Extraction vs Manual Invoice Edit:**
- What's not tested: Racing `POST /api/invoices/:id/extract` against `PATCH /api/invoices/:id` is uncovered.
- Files: `backend/src/modules/invoices/invoice-extraction.service.ts`, `backend/tests/integration/invoice-extraction.test.ts`
- Risk: Silent data loss of human corrections.
- Priority: Medium

---

*Concerns audit: 2026-12-22*
