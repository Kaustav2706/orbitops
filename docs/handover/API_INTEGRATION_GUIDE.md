# OrbitOps — Frontend & Integration API Guide

## 1. Base URL & Interactive Docs
- **Default Development Base URL:** `http://localhost:4000`
- **Swagger UI:** `http://localhost:4000/api/docs`
- **OpenAPI 3.1 JSON Spec:** `http://localhost:4000/api/docs.json` (also `/api/docs/openapi.json`)

---

## 2. Standard Request & Response Envelopes

### Required Headers
- `Authorization: Bearer <accessToken>` (all endpoints except `/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/docs*`)
- `x-workspace-id: <workspaceUuid>` (required on all workspace-scoped routes under `/api/policies`, `/api/vendors`, `/api/invoices`, `/api/approvals`, `/api/payments`, `/api/audit`, `/api/stellar/accounts/check`)
- `Idempotency-Key: <uniqueKey>` (supported on `POST /api/invoices/:id/extract` and `POST /api/payments/:invoiceId/prepare`)
- `X-Request-Id: <uuid>` (optional client trace ID; always echoed back in responses)

### Success & Error Shapes
- **Success:** `{ "success": true, "data": <payload> }`
- **Error:** `{ "success": false, "error": { "code": "<MACHINE_CODE>", "message": "...", "details": ... }, "requestId": "..." }`
- **Money Format:** Exact decimal strings with at most 7 decimal places (e.g. `"25.50"`, `"30"`, `"100.1234567"`). Never send IEEE-754 floats for monetary fields (`amount`, policy limits).

---

## 3. Authentication & Workspace Flow
1. **`POST /api/auth/register`** `{ name, email, password, workspaceName? }` → `201`: creates user + default `ADMIN` workspace, returns `{ user, workspaces, accessToken, expiresIn }`.
2. **`POST /api/auth/login`** `{ email, password }` → `200`: returns `{ user, workspaces, accessToken, expiresIn }`.
3. **`GET /api/auth/me`** → returns current user and active workspace roles (`ADMIN | REQUESTER | APPROVER | VIEWER`).
4. Manage workspaces/members via `/api/workspaces/*` (`ADMIN` required to add/update/remove members; cannot remove/demote last `ADMIN`).

---

## 4. End-to-End Business & Payment API Flows

### Step A — Policy Setup (`ADMIN`)
- `GET /api/policies` — Inspect current spending policy (default `maxSinglePaymentLimit: "0"` blocks payments until an `ADMIN` configures limits).
- `PUT /api/policies` or `PATCH /api/policies`:
  ```json
  {
    "maxSinglePaymentLimit": "500.00",
    "requireApprovalAbove": "50.00",
    "autoApproveLimit": "0",
    "allowSelfApproval": false,
    "requireApprovedVendor": true,
    "requireCompleteExtraction": false,
    "minApprovers": 1
  }
  ```

### Step B — Vendor Onboarding (`ADMIN` / `REQUESTER`)
- `POST /api/vendors` `{ name, walletAddress, email?, contactDetails? }` → `201` (always starts `isApproved: false`).
- `PATCH /api/vendors/:id` `{ isApproved: true }` (`ADMIN` only) → approves vendor for payments.

### Step C — Invoice Creation, Upload & AI Extraction (`ADMIN` / `REQUESTER`)
1. `POST /api/invoices` (or create empty `DRAFT` and attach document). Enforces workspace-scoped SHA-256 `invoiceFingerprint` duplicate check (`409 DUPLICATE_INVOICE`).
2. `POST /api/invoices/:id/upload` (`multipart/form-data`, field name `file`, max `MAX_UPLOAD_MB` default 10 MB, PDF/PNG/JPEG/WEBP).
3. `POST /api/invoices/:id/extract` (optional `{ idempotencyKey, force }`) → bridges securely to `ai-service/`. Flags prompt injection or low confidence as `NEEDS_CORRECTION`, and records traceable `FAILED` extraction history on upstream timeout/error (`502`/`504`) without overwriting invoice data.
4. `PATCH /api/invoices/:id` for human manual review/correction while invoice is editable (`DRAFT`, `EXTRACTED`, `NEEDS_CORRECTION`, `BLOCKED`, `READY_FOR_APPROVAL`).

### Step D — Policy Evaluation & Human Approvals
1. `POST /api/invoices/:id/evaluate` (`ADMIN`, `REQUESTER`, `APPROVER`) → deterministic check (`ALLOWED`, `BLOCKED`, or `NEEDS_APPROVAL`).
2. `POST /api/invoices/:id/submit` (`ADMIN`, `REQUESTER`) → `201` creates `ApprovalRequest` and moves invoice to `PENDING_APPROVAL`.
3. Approver calls `GET /api/approvals/pending` then `POST /api/approvals/:id/approve` (`{ reason? }`) or `POST /api/approvals/:id/reject` (`{ reason }`). Blocks self-approval by default, enforces `minApprovers`, and invalidates stale approvals if policy version changed (`409`).

### Step E — Stellar Testnet Payment, Receipts & Audit
1. `GET /api/stellar/config` & `POST /api/stellar/accounts/check` — Pre-flight Freighter network & trustline check.
2. `POST /api/payments/:invoiceId/prepare` (`ADMIN`, `APPROVER`; send `Idempotency-Key` + `{ sourceWallet }`) → returns `unsignedXdr`, `preparedTxHash`, `expiresAt`, `networkPassphrase`.
3. Sign `unsignedXdr` in Freighter locally (never send secret keys to backend).
4. `POST /api/payments/:paymentId/submit` (`ADMIN`, `APPROVER`; `{ signedXdr }`) → anti-tamper & signature verification → broadcasts to Testnet Horizon (`200 SUBMITTED` or `202 RECONCILIATION_REQUIRED`).
5. `GET /api/payments/:id/verify` — Queries Testnet Horizon and transitions `Payment` & `Invoice` to `CONFIRMED` ONLY upon verified ledger settlement.
6. `GET /api/payments/:paymentId/receipt` & `GET /api/payments/:paymentId/receipt/download` (PDF stream).
7. `GET /api/invoices/:id/history` — Full Invoice → Policy → Approval → Payment → Receipt → AuditEvents chain.
8. `GET /api/audit` (`ADMIN`, `APPROVER` only) — Append-only paginated audit trail.
