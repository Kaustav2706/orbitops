# Phase 09 — Frontend & End-to-End System Integration Spec

**Status:** Active (2026-12-22)
**Baseline Commit:** `3a0103384a55246bc4b621a02ae808017489a454`
**Source Findings:** `.planning/codebase/CONCERNS.md`, `.planning/codebase/INTEGRATIONS.md`, `.planning/FREIGHTER-INTEGRATION-CONTRACT.md`

## Objective
Align `frontend/`, `backend/`, OpenAPI docs, and Freighter wallet integration contracts so OrbitOps operates reliably end-to-end across auth, workspaces, vendors, invoices, AI extraction, policy evaluation, approvals, and non-custodial Stellar Testnet USDC payments — and eliminate the concrete integration bugs identified in the codebase map.

## Core Security Invariant (Non-Negotiable)
> **AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.**
- Zero secret custody in frontend or backend.
- All payment transitions remain strictly bounded by workspace RBAC, policy validation, idempotency, anti-tamper XDR checks, and independent Horizon ledger verification.

## Requirements & Acceptance Criteria

### Wave 1 — Backend & Contract Alignment
- **INT-01 (CORS Exposed Headers):** `backend/src/app.ts` exposes `X-Request-Id` and `Content-Disposition` so cross-origin frontend requests (`http://localhost:5173` → `http://localhost:4000`) read server download filenames and request correlation IDs.
- **INT-02 (Vendor Wallet Search):** `listVendors` in `backend/src/modules/vendors/vendors.service.ts` matches `query.search` against `walletAddress` in addition to `name` and `email`.
- **INT-03 (Invoice DTO Policy Metadata):** `InvoiceDto`, `invoiceSelect`, and `toInvoiceDto` in `backend/src/modules/invoices/invoices.service.ts` expose `policyStatus` and `policyReason` so the dashboard displays real policy state instead of guessing from `status`.
- **INT-04 (Evaluation Read Contract):** `GET /api/invoices/:id/evaluation` returns `200 { success: true, data: null }` when an invoice exists but has no recorded evaluation (still `404 INVOICE_NOT_FOUND` when the invoice itself does not exist).
- **INT-05 (Idempotency Key Consistency):** `preparePaymentHandler` in `backend/src/modules/payments/payments.controller.ts` rejects mismatched `body.idempotencyKey` and `Idempotency-Key` header with `400 IDEMPOTENCY_KEY_MISMATCH` (matching `extractInvoiceHandler`).
- **INT-06 (OpenAPI Conformance):** `backend/src/docs/openapi.schemas.ts` and `backend/src/docs/openapi.paths.ts` match actual runtime responses: `AuthSuccessData` (`user.updatedAt`, `workspaces[].name`, `workspaces[].joinedAt`, `tokenType`) and last-admin protection status (`400`, `LAST_ADMIN_REQUIRED`). Update `backend/tests/integration/openapi-hardening.test.ts` to assert these schema shapes.
- **INT-07 (Optimistic Locking Guards):**
  - `extractInvoiceDocument` (`backend/src/modules/invoices/invoice-extraction.service.ts`) uses `updateMany` guarded by `version: existing.version`, incrementing `version`, and throws `409 CONFLICT` if modified concurrently during slow AI extraction.
  - Invoice status updates in `backend/src/modules/payments/payments.service.ts` include expected `status` guards (and verify update count where applicable) so concurrent mutations cannot silently clobber state.

### Wave 2 — Frontend Integration & Bug Fixes
- **INT-08 (Freighter Contract Alignment):**
  - `frontend/src/lib/freighter.ts` accepts an optional `expectedPassphrase` (from `GET /api/stellar/config`, defaulting to Testnet passphrase), validates `netRes.network === 'TESTNET'` and Stellar public key format (`isStellarPublicKey`), and provides a single-prompt signing option when the wallet was just connected.
  - `PaymentExecutionPage.tsx` fetches `stellar.config()`, checks `payment.expiresAt` before calling `signTransaction`, and avoids duplicate Freighter extension prompts.
  - `InvoiceReviewPage.tsx` gates "Generate Unsigned XDR" on a passing `accountCheck.ready === true` for the current `sourceWallet` (or displays clear inline reason why checking is required).
- **INT-09 (Payment Polling Rate-Limit Fix):** `PaymentExecutionPage.tsx` stops double-polling `GET /api/payments/:id` while `verifyQuery` is active, syncs `verifyQuery.data.payment` directly into the `['payment', ...]` cache, and bounds polling retries/duration cleanly so staying on a submitted payment cannot exhaust the backend 300 req/15 min limiter.
- **INT-10 (Stable Client Idempotency Keys):** `InvoiceReviewPage.tsx` keeps a stable `prepareIdempotencyKey` per invoice/wallet attempt in component state (regenerated only when wallet/invoice changes or after a confirmed new payment cycle), so retries replay idempotently instead of sending fresh UUIDs.
- **INT-11 (Global `401` Session Expiry Handling):** `frontend/src/lib/api.ts` supports an unauthorized callback registered by `AuthContext.tsx` so expired/invalid JWTs on any authenticated request clear local session state and redirect cleanly to `/login`.
- **INT-12 (Targeted Frontend Bug Fixes):**
  - `AuthContext.tsx` / `WorkspacesPage.tsx`: `refreshSession()` returns normalized `ActiveWorkspace[]`, and `selectWorkspace(id, overrideList?)` eliminates the stale closure after creating a new workspace.
  - `AuditTrailPage.tsx`: gates `auditQuery` with `hasRoleAccess` so `REQUESTER`/`VIEWER` roles never trigger guaranteed `403` requests.
  - `DashboardPage.tsx`: uses `inv.policyStatus` when present in `getPolicyCheckBadge`.
  - `InvoiceReviewPage.tsx`:
    - Approve button label matches actual behavior (`Approve Invoice`) and auto-opens the Prepare XDR modal if the user has payment execution role.
    - Move `"Whitelisted"` badge to Vendor Name context instead of Invoice Number.
    - Include `updatedAt` in the document preview effect dependency so same-filename re-uploads refresh cleanly.
    - Add an editable `currency` input matching the form state.
  - `SettingsPage.tsx`: separate `inviteError` state for the Add Member modal so errors don't mirror onto the page banner.
  - `InvoiceIntakePage.tsx`: surface extraction failures as a visible warning query param/banner on navigation instead of silently swallowing errors.

### Wave 3 — Verification & Documentation
- **INT-13 (Contract & Unit Verification):** Add `frontend/` Vitest unit tests (or check feasibility with existing tooling) and lint/typecheck scripts where appropriate; run all available static checks and tests across `backend/`, `frontend/`, and `ai-service/`.
- **INT-14 (Doc Sync):** Update `docs/handover/KNOWN_LIMITATIONS.md`, `.planning/FREIGHTER-INTEGRATION-CONTRACT.md`, `.planning/ROADMAP.md`, and `.planning/STATE.md` to reflect the merged frontend, completed Phase 09 integration fixes, and exact verified vs unverified status (explicitly noting missing local `node_modules`/`.env`/PostgreSQL/Freighter/funded Testnet USDC if not available).

## Explicit Non-Goals (Deferred to Wave 4 / Future Phase)
- Admin manual reconciliation endpoint & UI for `RECONCILIATION_REQUIRED`.
- Dedicated `gstin` / `vendorTaxId` Prisma migration.
- Cookie-based JWT/refresh-token auth refactor & asymmetric JWT rotation.
- Redis rate limiter, S3 object storage adapter, cursor pagination across 200-row caps.
- Dynamic `demoData.ts` code-splitting & monorepo package manager consolidation.
- `pnpm audit` major upgrades (`zod@4`, `prisma@7`, `@stellar/stellar-sdk@14`).
