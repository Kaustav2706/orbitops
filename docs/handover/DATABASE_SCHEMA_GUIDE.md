# OrbitOps — Database Schema Guide

Database engine: **PostgreSQL 18+** managed via **Prisma ORM** (`backend/prisma/schema.prisma`).
Monetary precision: All currency/token amounts are persisted as PostgreSQL `DECIMAL(18, 7)` and manipulated in TypeScript strictly via `BigInt` 7-decimal asset base units (`backend/src/utils/money.ts`).

---

## 1. Core Models & Multi-Tenant Workspace Isolation
Every business table (`WorkspacePolicy`, `Vendor`, `Invoice`, `PolicyEvaluation`, `ApprovalRequest`, `ApprovalDecision`, `Payment`, `PaymentReceipt`, `AuditEvent`) carries a non-null `workspaceId` foreign key with composite indexes scoped by `workspaceId`. Every service query filters explicitly by `workspaceId` verified via `requireWorkspace()`.

- **`User`**: `id`, `name`, `email` (unique), `passwordHash` (Argon2id — stripped from all DTOs).
- **`Workspace` & `WorkspaceMember`**: Join table with `@@unique([workspaceId, userId])` and `WorkspaceRole` enum (`ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`).
- **`WorkspacePolicy`**: One-to-one with `Workspace` (`workspaceId` unique). Stores `maxSinglePaymentLimit`, `requireApprovalAbove`, `autoApproveLimit`, `allowSelfApproval`, `requireApprovedVendor`, `requireCompleteExtraction`, `minApprovers`, `allowedCurrencies`, `allowedAssetCodes`, `version` (incremented on every mutation).

---

## 2. Procurement, Policy & Approval Lifecycle
- **`Vendor`**: Scoped by `(workspaceId, walletAddress)` unique constraint. `isApproved` defaults to `false`; only `ADMIN` may approve/block or change `walletAddress`. Rotating `walletAddress` invalidates prior approval.
- **`Invoice`**: Scoped by `@@unique([workspaceId, invoiceFingerprint])` deterministic SHA-256 hash to prevent workspace duplicate submissions (including concurrent races via `P2002`). Tracks strict state transitions (`DRAFT` → `EXTRACTED` / `NEEDS_CORRECTION` / `BLOCKED` / `READY_FOR_APPROVAL` → `PENDING_APPROVAL` → `APPROVED` / `REJECTED` → `PAYMENT_PREPARED` → `SUBMITTED` → `CONFIRMED` / `FAILED` / `RECONCILIATION_REQUIRED`).
- **`InvoiceExtraction`**: Linked to `Invoice` with `@@unique([invoiceId, idempotencyKey])` and `(invoiceId, documentSha256)` cache lookup. Records `SUCCEEDED`, `NEEDS_CORRECTION`, or traceable `FAILED` attempts without losing original invoice data.
- **`PolicyEvaluation`**: Immutable snapshot of each policy run (`policyVersion`, `decision`, `reasonCodes`, `explanations`, `policySnapshot`, `invoiceAmount`).
- **`ApprovalRequest` & `ApprovalDecision`**: Links `Invoice` + `PolicyEvaluation` (`policyVersion`, `requiredApprovals`, `version` optimistic lock). `ApprovalDecision` enforces `@@unique([approvalRequestId, approverId])` so an approver cannot double-vote, and multi-approver concurrency uses atomic DB checks.

---

## 3. Payment, Receipt & Append-Only Audit Relationships
- **`Payment`**: Linked to `Workspace`, `Invoice`, `User` (`initiatedBy`), plus `approvalRequestId` & `policyEvaluationId` traceability references. Enforces `@@unique([workspaceId, idempotencyKey])` and unique nullable `transactionHash` (`@unique`), optimistic `version`, `unsignedXdr`, `preparedTxHash`, `expiresAt`, and status lifecycle (`PREPARED` → `SUBMISSION_PENDING` → `SUBMITTED` → `CONFIRMED` | `FAILED` | `RECONCILIATION_REQUIRED` | `EXPIRED`).
- **`PaymentReceipt`**: One-to-one with `Payment` (`paymentId` unique) and unique `receiptNumber` (`RCPT-...`). Captures `ReceiptVerificationStatus`, verified amount/asset/wallets, `transactionHash`, `ledger`, `confirmedAt`, and `receiptPayload`. Never marks `CONFIRMED` without verified payment status, hash, and timestamp.
- **`AuditEvent`**: Append-only audit table with composite indexes on `(workspaceId, createdAt)`, `(workspaceId, action, createdAt)`, `(workspaceId, entityType, entityId, createdAt)`, and `(workspaceId, actorId, createdAt)`.

---

## 4. Applied Migrations (Do Not Alter History)
1. `20261218000000_init` — Initial schema foundation.
2. `20261218053829_m3_vendor_invoice_fields` — Vendor & Invoice fields + unique fingerprint constraints.
3. `20261218060000_m4_invoice_extraction_tracking` — Extraction idempotency, status, warnings & latency.
4. `20261218070000_m5_policy_and_approvals` — Versioned policies, `PolicyEvaluation`, multi-approver `ApprovalDecision`, optimistic locking.
5. `20261218080000_m6_stellar_payments` — Non-custodial XDR tracking, expiry, `SUBMISSION_PENDING`, `EXPIRED`.
6. `20261218070251_m7_audit_and_receipts` — `PaymentReceipt`, `ReceiptVerificationStatus`, composite `AuditEvent` indexes.
