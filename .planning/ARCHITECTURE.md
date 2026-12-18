# OrbitOps — Backend Architecture

## 1. Architectural Style
Modular service-oriented architecture split into two cleanly isolated runtimes:
- **`backend/` (Node.js + Express + TypeScript + Prisma + PostgreSQL):** Owns authentication, workspace RBAC, private document storage, vendors, invoices, duplicate fingerprinting, extraction idempotency, deterministic policies, approvals, audit trail, and Stellar transactions.
- **`ai-service/` (Python + FastAPI + PyMuPDF + OpenCV + PaddleOCR/RapidOCR + Pydantic v2):** Stateless document parsing, image preprocessing, OCR, and AI extraction service with **zero** PostgreSQL/Prisma access, authenticated exclusively via `X-Internal-Service-Key` (constant-time `hmac.compare_digest`) over loopback/private network.
- **Jobs:** Background `payment-confirmation.job.ts` polling `SUBMITTED` payments for final on-chain confirmation.

## 2. Core Data Flow
```text
[Client / React UI]
   │
   ├─► POST /api/invoices (+ upload) ──► Private Local Storage (magic-byte + UUID)
   │
   ├─► POST /api/invoices/:id/extract ──► Node AI Client (timeout + idempotency)
   │                                          │ multipart + X-Internal-Service-Key
   │                                          ▼
   │                                      Python FastAPI (PyMuPDF + OpenCV + OCR + LLM)
   │                                          │ Pydantic Decimal strings + warnings
   │                                          ▼
   │                                      Node Zod/Stroops/StrKey Revalidation ──► InvoiceExtraction + EXTRACTED | NEEDS_CORRECTION
   │
   ├─► POST /api/invoices/:id/evaluate ──► Deterministic Policy Engine (BigInt stroops) ──► BLOCKED | READY_FOR_APPROVAL
   │
   ├─► POST /api/invoices/:id/submit ──► ApprovalRequest (PENDING_APPROVAL)
   │
   ├─► POST /api/approvals/:id/approve|reject ──► RBAC + No Self-Approval ──► APPROVED | REJECTED
   │
   ├─► POST /api/payments/:invoiceId/prepare ──► Re-check Policy + Idempotency ──► Stellar TransactionBuilder ──► Unsigned XDR
   │
   ├─► [User Wallet (e.g. Freighter) Signs Unsigned XDR Client-Side]
   │
   ├─► POST /api/payments/:paymentId/submit ──► Verify Signed XDR Matches Payment Record ──► Stellar RPC/Horizon Submit ──► SUBMITTED
   │
   └─► GET /api/payments/:id/verify (+ Background Job) ──► Stellar Ledger Verification ──► CONFIRMED | FAILED | RECONCILIATION_REQUIRED
```

## 3. Stellar Integration Strategy
- **Network:** Stellar Testnet (`Test SDF Network ; September 2015`).
- **Primary RPC Client:** `rpc.Server` (`https://soroban-testnet.stellar.org`) for `getAccount` (sequence number), `getFeeStats`, `sendTransaction`, and `getTransaction`.
- **Horizon Client (Complementary):** `Horizon.Server` (`https://horizon-testnet.stellar.org`) for verifying destination USDC trustline readiness and enriching verified payment receipts (ledger, fee charged, paging token/created_at).
- **Asset:** Classic Stellar USDC (`Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5')`). No Soroban smart contract required for MVP direct USDC payment.
- **Anti-Tampering Verification on Submit:** Backend decodes `signedXdr` via `TransactionBuilder.fromXDR`, verifies:
  1. Exactly 1 `payment` operation (matching prepared transaction structure).
  2. `destination === payment.destination`.
  3. `asset.code === 'USDC'` and `asset.issuer === configuredUsdcIssuer`.
  4. Exact `amount` equals `payment.amount` formatted to Stellar precision.
  5. At least one cryptographic signature present (`tx.signatures.length >= 1`), and optionally verifies signature against expected `sourceAccount` public key.

## 4. Money Representation Strategy
- Stellar issued assets (including USDC) support up to 7 decimal places (`1 asset unit = 10,000,000 asset base units`).
- Database stores `DECIMAL(18, 7)` (exact fixed-point).
- Application domain parses string/Prisma.Decimal values into `bigint` asset base units via `src/utils/money.ts` (`parseAmountToBaseUnits`, `formatBaseUnitsToDecimal`).
- All arithmetic, comparisons, policy thresholds, and Stellar amount comparisons run exclusively on `bigint` asset base units.

## 5. Invoice State Machine
Allowed transitions (enforced in `src/modules/invoices/invoice-state-machine.ts`):
- `DRAFT` -> `EXTRACTED`, `NEEDS_CORRECTION`, `BLOCKED`, `READY_FOR_APPROVAL`
- `EXTRACTED` -> `NEEDS_CORRECTION`, `BLOCKED`, `READY_FOR_APPROVAL`, `DRAFT`
- `NEEDS_CORRECTION` -> `DRAFT`, `EXTRACTED`, `BLOCKED`, `READY_FOR_APPROVAL`
- `BLOCKED` -> `DRAFT`, `NEEDS_CORRECTION`, `READY_FOR_APPROVAL` (only after invoice/vendor remediation & re-evaluation)
- `READY_FOR_APPROVAL` -> `PENDING_APPROVAL`, `BLOCKED`, `NEEDS_CORRECTION`
- `PENDING_APPROVAL` -> `APPROVED`, `REJECTED`, `BLOCKED`
- `APPROVED` -> `PAYMENT_PREPARED`, `BLOCKED`
- `REJECTED` -> `DRAFT`, `NEEDS_CORRECTION` (if reopened/edited; otherwise terminal)
- `PAYMENT_PREPARED` -> `SUBMITTED`, `FAILED`, `APPROVED` (if payment expired/cancelled before submission)
- `SUBMITTED` -> `CONFIRMED`, `FAILED`, `RECONCILIATION_REQUIRED`
- `RECONCILIATION_REQUIRED` -> `CONFIRMED`, `FAILED`
- `FAILED` -> `APPROVED` (for retry with new idempotency key), `RECONCILIATION_REQUIRED`
- `CONFIRMED` -> terminal

## 6. Database Schema Overview (Prisma)
Core entities:
- `User`, `Workspace`, `WorkspaceMember` (`ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`)
- `WorkspacePolicy` (configurable spending limits per workspace with safe defaults)
- `Vendor` (unique `(workspaceId, walletAddress)` or indexed, `isApproved`)
- `Invoice` (unique `(workspaceId, invoiceFingerprint)`, `DECIMAL(18,7)`, `status`, `createdBy`)
- `InvoiceExtraction` (raw structured JSON + confidence JSON + provider)
- `ApprovalRequest` (`invoiceId`, `requestedBy`, `approverId`, `status`, `reason`, `decidedAt`)
- `Payment` (unique `(workspaceId, idempotencyKey)` / `idempotencyKey`, `transactionHash` unique nullable, `unsignedXdr`, `status`)
- `AuditEvent` (append-only log per workspace)

## 7. API Response Envelope
Consistent JSON format:
- Success: `{ "success": true, "data": ..., "meta"?: ... }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details"?: ... }, "requestId"?: "..." }`
