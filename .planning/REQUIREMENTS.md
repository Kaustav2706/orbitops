# OrbitOps — Requirements Specification

## 1. Functional Requirements

### FR-AUTH: Authentication & Workspace RBAC
- **FR-AUTH-01:** Register user with name, email, and Argon2-hashed password; optionally create or join a default workspace.
- **FR-AUTH-02:** Authenticate via email/password and issue signed JWT access tokens.
- **FR-AUTH-03:** `GET /api/auth/me` returns authenticated user profile and workspace memberships/roles.
- **FR-AUTH-04:** Enforce workspace membership (`X-Workspace-Id` or single-workspace resolution) and RBAC roles: `ADMIN`, `REQUESTER`, `APPROVER`, `VIEWER`.

### FR-VENDOR: Vendor Management
- **FR-VENDOR-01:** Create, list, retrieve, and update vendors scoped to a workspace.
- **FR-VENDOR-02:** Validate Stellar destination wallet addresses using `StrKey.isValidEd25519PublicKey`.
- **FR-VENDOR-03:** Approve or block vendors (`isApproved`); only `ADMIN` (or configured `APPROVER` if permitted, strictly `ADMIN` by default) may approve/block vendors. AI cannot change vendor approval status.

### FR-INVOICE: Invoice Management & Duplicate Detection
- **FR-INVOICE-01:** Create invoices manually (`POST /api/invoices`) or upload PDF/image documents (`POST /api/invoices/:id/upload`).
- **FR-INVOICE-02:** Validate uploaded files by extension, MIME type (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`), and max file size (`MAX_UPLOAD_MB`, default 10 MB). Store files privately outside public static routes.
- **FR-INVOICE-03:** Compute deterministic SHA-256 `invoiceFingerprint` over normalized `(workspaceId, vendorId/vendorName, invoiceNumber, exactAmountStroops, currency, assetCode)` and enforce uniqueness via DB constraints and service checks.
- **FR-INVOICE-04:** Enforce strict invoice state machine transitions across:
  `DRAFT`, `EXTRACTED`, `NEEDS_CORRECTION`, `BLOCKED`, `READY_FOR_APPROVAL`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `PAYMENT_PREPARED`, `SUBMITTED`, `CONFIRMED`, `FAILED`, `RECONCILIATION_REQUIRED`.

### FR-AI: AI Invoice Extraction
- **FR-AI-01:** Provider-independent `AIProvider` interface with concrete adapter(s) and deterministic mock provider for tests.
- **FR-AI-02:** Extract text from PDF (`pdf-parse`) and fallback OCR (`tesseract.js`) for scanned PDFs/images.
- **FR-AI-03:** Produce Zod-validated structured JSON: vendor name, invoice number, invoice date, due date, total amount, currency, optional destination wallet, line items, per-field confidence scores, and warnings.
- **FR-AI-04:** Treat document content as untrusted input (prompt-injection isolation). Allow manual correction when extraction fails or returns `NEEDS_CORRECTION`.

### FR-POLICY: Deterministic Policy Engine
- **FR-POLICY-01:** Independent of AI; evaluates exact integer stroops (`BigInt`) — never floating-point `number`.
- **FR-POLICY-02:** Check rules: vendor approved, no duplicate invoice, positive amount, within workspace spending limits, destination wallet matches approved vendor wallet, eligible invoice state, and valid approval presence.
- **FR-POLICY-03:** Return `ALLOWED`, `BLOCKED`, or `NEEDS_APPROVAL` with explicit human-readable rule explanations.

### FR-APPROVAL: Human Approval Workflow
- **FR-APPROVAL-01:** Submit eligible invoice for approval (`POST /api/invoices/:id/submit`), creating an `ApprovalRequest` and moving invoice to `PENDING_APPROVAL`.
- **FR-APPROVAL-02:** List pending approvals (`GET /api/approvals/pending`), approve (`POST /api/approvals/:id/approve`), or reject (`POST /api/approvals/:id/reject`) with mandatory actor identity, timestamp, and rejection reason.
- **FR-APPROVAL-03:** Prevent unauthorized roles (`REQUESTER`, `VIEWER`) from approving, and prevent requesters from self-approving their own invoice requests by default.

### FR-STELLAR: Stellar USDC Payment Service
- **FR-STELLAR-01:** Configure Stellar Testnet (`Test SDF Network ; September 2015`), Stellar RPC (`https://soroban-testnet.stellar.org`), Horizon (`https://horizon-testnet.stellar.org`), and Testnet USDC (`USDC` issued by `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`; SAC ID `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).
- **FR-STELLAR-02:** `POST /api/payments/:invoiceId/prepare`: Verify `APPROVED` state, re-run policy check, enforce idempotency key, validate sender/destination addresses and USDC trustline readiness, build unsigned Classic `Operation.payment` XDR, store `Payment` (`PREPARED`), transition invoice to `PAYMENT_PREPARED`.
- **FR-STELLAR-03:** `POST /api/payments/:paymentId/submit`: Parse submitted `signedXdr`, verify network passphrase, signature presence, exact destination, USDC asset, and exact amount against stored `Payment` record (anti-tampering), submit to Stellar Testnet, store `transactionHash`, mark `SUBMITTED` (never `CONFIRMED` on attempt).
- **FR-STELLAR-04:** `GET /api/payments/:id/verify` & background confirmation job: Poll/query Stellar network to confirm ledger execution result, transition to `CONFIRMED`, `FAILED`, or `RECONCILIATION_REQUIRED`, and generate payment receipt payload.

### FR-AUDIT: Append-Only Audit Trail
- **FR-AUDIT-01:** Append-only `AuditEvent` records for invoice creation, extraction, policy evaluation, approval/rejection, payment preparation, payment submission, and payment confirmation/failure.
- **FR-AUDIT-02:** Never log secrets, private keys, JWTs, or raw sensitive document binaries in audit metadata.

## 2. Non-Functional Requirements
- **NFR-01:** TypeScript `strict: true`, zero `any` leaks on trust boundaries, Zod input validation on every route.
- **NFR-02:** Financial precision using `BigInt` stroops (7 decimal places) and PostgreSQL `DECIMAL(18, 7)`.
- **NFR-03:** Atomic Prisma `$transaction` blocks for all critical state transitions (approvals, payment preparation, submission, verification).
- **NFR-04:** Rate limiting, helmet security headers, CORS restricted to `FRONTEND_ORIGIN`, structured JSON logging, centralized error handling.
- **NFR-05:** Automated test suite (unit, integration, and optional live Testnet integration suite) + OpenAPI/Swagger documentation.
