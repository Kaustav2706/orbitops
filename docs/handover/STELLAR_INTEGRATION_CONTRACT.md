# OrbitOps — Stellar Blockchain & Freighter Integration Contract

## 1. Network & Asset Scope (Testnet Exclusively)
OrbitOps M1–M8 targets **Stellar Testnet exclusively**. Mainnet transactions are intentionally disabled in `backend/src/config/env.ts` and `stellar.config.ts`:

- **Network:** `testnet`
- **Passphrase:** `Test SDF Network ; September 2015`
- **Horizon Endpoint:** `https://horizon-testnet.stellar.org`
- **Soroban RPC Endpoint:** `https://soroban-testnet.stellar.org`
- **Asset Code:** `USDC`
- **Official Testnet USDC Issuer:** `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- **Testnet USDC SAC ID:** `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`

*(Detailed `@stellar/freighter-api` client snippets are also kept in `../../.planning/FREIGHTER-INTEGRATION-CONTRACT.md`.)*

---

## 2. Strict Non-Custodial Responsibility Split

| Layer | Owns | Must NEVER Do |
| :--- | :--- | :--- |
| **Frontend + Freighter Wallet** | Wallet connection, network validation, user review prompt, Ed25519 local signing of `unsignedXdr` | Modify transaction fields, accept/store user seed phrases, auto-sign, declare settlement confirmed without backend `/verify` |
| **OrbitOps Backend** | Invoice/approval/policy validation, live Horizon trustline & balance checks, XDR construction, anti-tamper & signature inspection, Horizon broadcast & settlement verification | Request/store/log secret keys (`S...`) or seed phrases, sign payer transactions server-side, mark payments `CONFIRMED` on submission attempt alone |
| **Stellar Testnet** | Final signature & sequence validation, ledger consensus, canonical settlement source of truth | Store raw invoice documents or PII on-chain |

---

## 3. Required Payment & Wallet Lifecycle

1. **Fetch Config:** `GET /api/stellar/config` → verify connected Freighter network passphrase equals `data.networkPassphrase` (`"Test SDF Network ; September 2015"`). Reject Mainnet wallets cleanly in UI.
2. **Account & Trustline Check:** `POST /api/stellar/accounts/check` with `{ sourceWallet, destinationWallet, amount }`. Display actionable remediation if:
   - Source/destination lacks XLM (`https://horizon-testnet.stellar.org/friendbot?addr=<PUBLIC_KEY>`).
   - Source/destination lacks an authorized `USDC` trustline (`USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).
   - Source lacks Testnet `USDC` (`https://faucet.circle.com/`).
3. **Prepare Payment (`POST /api/payments/:invoiceId/prepare`):**
   - Supply `Idempotency-Key` header and `{ sourceWallet }`.
   - Backend validates `Invoice.status === 'APPROVED'`, `Vendor.isApproved === true`, unchanged `destinationWallet`, non-stale `WorkspacePolicy`, live Testnet balances/trustlines, and persists `Payment` (`status: 'PREPARED'`).
   - Response returns `payment.id`, `payment.unsignedXdr`, `payment.preparedTxHash`, `payment.expiresAt`.
4. **Local Wallet Signing:**
   - Re-verify active wallet address & network immediately before signing.
   - Invoke Freighter `signTransaction(payment.unsignedXdr, { networkPassphrase: payment.networkPassphrase, address: sourceWallet })`.
   - If the user rejects in Freighter, abort cleanly without modifying backend state.
5. **Anti-Tamper Submit (`POST /api/payments/:paymentId/submit`):**
   - Send `{ signedXdr }`.
   - Backend decodes XDR via `TransactionBuilder.fromXDR` and verifies exact equality against the persisted `Payment` record:
     - Testnet passphrase & exact `preparedTxHash` / time bounds / fee bound
     - Exact source account, sequence number, single `payment` operation
     - Exact destination wallet, `USDC` code, Testnet `USDC` issuer, and `BigInt` base-unit amount
     - Valid Ed25519 signature(s) satisfying Stellar account signer thresholds
   - Broadcasts to Horizon Testnet → returns `200` (`status: 'SUBMITTED'`, `transactionHash`) or `202` (`status: 'RECONCILIATION_REQUIRED'` on ambiguous timeout).
6. **Ledger Confirmation (`GET /api/payments/:id/verify`):**
   - Poll every 3–5 seconds until `verification.verified === true` and `payment.status === 'CONFIRMED'` (or terminal `FAILED` / `EXPIRED` / `RECONCILIATION_REQUIRED`).
   - Only `CONFIRMED` payments promote `PaymentReceipt.verificationStatus` to `CONFIRMED` and `Invoice.status` to `CONFIRMED`.
