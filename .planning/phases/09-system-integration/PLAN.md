# Phase 09 — System Integration Execution Plan

**Spec:** `.planning/phases/09-system-integration/SPEC.md`
**Strategy:** Wave-ordered implementation with Gravitas evidence-backed verification.

## Wave 1: Backend & OpenAPI Contract Alignment
1. `backend/src/app.ts` — Add `exposedHeaders: ['X-Request-Id', 'Content-Disposition']` to `cors(...)`.
2. `backend/src/modules/vendors/vendors.service.ts` — Include `walletAddress` in `listVendors` `OR` filter.
3. `backend/src/modules/invoices/invoices.service.ts` — Expose `policyStatus` and `policyReason` on `InvoiceDto`, `invoiceSelect`, and `toInvoiceDto`.
4. `backend/src/modules/policies/policies.service.ts` + `invoices.controller.ts` — Return `null` from `getLatestInvoiceEvaluation` when no evaluation exists (keeping `404` when invoice is missing).
5. `backend/src/modules/payments/payments.controller.ts` — Reject mismatched `body.idempotencyKey` vs `Idempotency-Key` header with `400 IDEMPOTENCY_KEY_MISMATCH`.
6. `backend/src/modules/invoices/invoice-extraction.service.ts` — Guard extraction `invoice` write with `updateMany` + `version: existing.version` (throwing `409 CONFLICT` on stale concurrent edit) and increment `version`.
7. `backend/src/modules/payments/payments.service.ts` — Add expected `status` guards on `tx.invoice.updateMany` calls during submit, confirm, fail, expire, and reconciliation transitions.
8. `backend/src/docs/openapi.schemas.ts` & `backend/src/docs/openapi.paths.ts` — Fix `AuthSuccessData` (`name`, `joinedAt`, `tokenType`, `user.updatedAt`), `Invoice` (`policyStatus`, `policyReason`), evaluation `200 null` response, and last-admin `400` response.
9. `backend/tests/integration/openapi-hardening.test.ts` — Add assertions for fixed OpenAPI schema fields & status codes.

## Wave 2: Frontend Integration & Bug Fixes
1. `frontend/src/types/api.ts` — Add `policyStatus`/`policyReason` on `Invoice`; ensure `AuthWorkspaceSummary` matches backend (`name`, `joinedAt`).
2. `frontend/src/lib/freighter.ts` — Accept `expectedPassphrase`, verify `netRes.network === 'TESTNET'` and `isStellarPublicKey`, avoid redundant `requestAccess`/`getNetworkDetails` prompts when already verified.
3. `frontend/src/lib/api.ts` — Register global `401` unauthorized callback (`setUnauthorizedHandler`) invoked on authenticated `401` responses (excluding `/api/auth/login` and `/api/auth/register`).
4. `frontend/src/context/AuthContext.tsx` & `frontend/src/pages/WorkspacesPage.tsx` — Return normalized workspaces from `refreshSession()`, support `selectWorkspace(id, overrideList?)`, and hook up `setUnauthorizedHandler` to clear session and let router redirect to `/login`.
5. `frontend/src/pages/AuditTrailPage.tsx` — Gate `auditQuery` with `hasRoleAccess`.
6. `frontend/src/pages/DashboardPage.tsx` — Prefer `inv.policyStatus` in `getPolicyCheckBadge`.
7. `frontend/src/pages/PaymentExecutionPage.tsx` — Fetch `stellar.config()`, consolidate polling (`verifyQuery` syncs `['payment', ...]` cache; stop redundant `paymentQuery` interval while verifying), enforce `payment.expiresAt` pre-sign guard, and use single-prompt Freighter signing flow.
8. `frontend/src/pages/InvoiceReviewPage.tsx` — Stable `prepareIdempotencyKey` per invoice/wallet attempt; gate "Generate Unsigned XDR" on `accountCheck?.ready === true`; fix approve button/flow & `"Whitelisted"` badge placement; refresh preview on `updatedAt`; add `currency` input; show extraction-error banner if passed via `?extractError=1`.
9. `frontend/src/pages/SettingsPage.tsx` — Separate `inviteError` state for Add Member modal.
10. `frontend/src/pages/InvoiceIntakePage.tsx` — Navigate with `?extractError=1` (plus message via router state) when post-upload AI extraction fails.

## Wave 3: Verification & Doc Sync
1. Inspect existing backend tests affected by `INT-04` (`GET /evaluation` returning `200 null`) and `INT-03` (`policyStatus`/`policyReason`), update assertions if needed.
2. Run available checks across `backend/`, `frontend/`, and `ai-service/` (checking cleanly whether dependencies exist; if not installed, report exact status transparently without fabricating pass results).
3. Update `docs/handover/KNOWN_LIMITATIONS.md`, `.planning/FREIGHTER-INTEGRATION-CONTRACT.md`, `.planning/ROADMAP.md`, and `.planning/STATE.md`.

## Verification Checklist
- [ ] All Wave 1 edits applied and self-consistent across TypeScript types & OpenAPI schemas.
- [ ] All Wave 2 edits applied cleanly with no unused imports or broken types.
- [ ] Backend unit/integration tests & typecheck/lint/build verified (or exact blocker reported).
- [ ] Frontend typecheck/build verified (or exact blocker reported).
- [ ] AI service pytest verified (or exact blocker reported).
- [ ] Docs updated accurately with verified vs unverified items clearly separated.
