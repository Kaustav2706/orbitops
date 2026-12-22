# OrbitOps — Frontend & Freighter Wallet Integration Contract

## 1. Repository Architecture Decision

Repository inspection of `c:\projects and hackathons\orbitops` confirms that the workspace contains:
- `.planning/` — Architecture, requirements, roadmap, and milestone tracking documents
- `backend/` — Node.js + Express + TypeScript + Prisma + PostgreSQL REST API
- `ai-service/` — Python FastAPI OCR & AI extraction microservice

**Status Update (2026-12-22 — Phase 09):** The React + Vite frontend now exists in `frontend/` (merged in commit `3a01033`), with `frontend/src/lib/freighter.ts`, `frontend/src/pages/InvoiceReviewPage.tsx`, and `frontend/src/pages/PaymentExecutionPage.tsx` updated in Phase 09 to follow this contract (canonical `GET /api/stellar/config` passphrase validation, `network === 'TESTNET'` and public-key checks, `accountCheck.ready` gating, `payment.expiresAt` pre-sign guard, and single-prompt signing via `skipReconnect`). Live Chromium extension E2E signing remains unverified until run with Freighter installed.

This document defines the **Freighter (`@stellar/freighter-api`) Integration Contract** against the implemented M6+ backend endpoints so the React frontend binds cleanly without custody of private keys or seed phrases.

---

## 2. Security Principles (Non-Custodial)

1. **Zero Secret Custody:** Neither the React frontend nor the Node.js backend ever requests, stores, transmits, or logs wallet seed phrases or `S...` secret keys.
2. **Backend Authorization First:** The frontend **never** determines approval or payment eligibility. `POST /api/payments/:invoiceId/prepare` enforces workspace RBAC (`ADMIN` or `APPROVER`), approved invoice/vendor state, unchanged destination wallet, fresh `WorkspacePolicy`, and idempotency before returning `unsignedXdr`.
3. **Wallet Signs Exact Backend Payload:** Freighter must receive the exact `unsignedXdr` and `networkPassphrase` returned by `/api/payments/:invoiceId/prepare`. Any mutation to amount, destination, asset issuer, time bounds, fee bound, or operations causes `POST /api/payments/:paymentId/submit` to reject the transaction.
4. **Chain-Verified Settlement Only:** Transaction confirmation is never assumed from Freighter signing or HTTP `200` submission alone; the UI must poll `GET /api/payments/:id/verify` until `verification.verified === true` and `payment.status === 'CONFIRMED'`.

---

## 3. Prerequisites & Account Setup (Stellar Testnet)

- Install **Freighter** browser extension and switch it to **Testnet** (`Test SDF Network ; September 2015`).
- Fund the payer and vendor Testnet wallets with XLM via official Stellar Friendbot (`https://horizon-testnet.stellar.org/friendbot?addr=<PUBLIC_KEY>`).
- Add a `USDC` trustline to both accounts (`Asset Code: USDC`, `Issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).
- Obtain Testnet USDC for the payer wallet from Circle's official faucet at **`https://faucet.circle.com/`**:
  1. Select token **USDC**.
  2. Select network **Stellar Testnet**.
  3. Paste the Freighter Testnet public key (`G...`) and request funds (requires existing XLM + USDC trustline).

---

## 4. End-to-End Frontend ↔ Freighter ↔ Backend Flow

### Step 1 — Fetch Canonical Stellar Config (`GET /api/stellar/config`)
- **Headers:** `Authorization: Bearer <jwt>`
- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "network": "testnet",
      "networkPassphrase": "Test SDF Network ; September 2015",
      "horizonUrl": "https://horizon-testnet.stellar.org",
      "rpcUrl": "https://soroban-testnet.stellar.org",
      "usdcAssetCode": "USDC",
      "usdcIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      "usdcAssetId": "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
      "txTimeoutSeconds": 180,
      "maxFeeBaseUnits": 100000
    }
  }
  ```

### Step 2 — Connect Wallet, Read Public Key & Verify Testnet Network
Using `@stellar/freighter-api`:
1. Call `isConnected()` to verify the Freighter extension is installed; if absent, prompt user to install Freighter.
2. Call `requestAccess()` and read `{ address, error }` (or `getAddress()`). Reject if `error` is returned or `address` does not match Stellar `G[A-Z2-7]{55}`.
3. Call `getNetwork()` / `getNetworkDetails()`. Verify `network === 'TESTNET'` and `networkPassphrase === config.networkPassphrase` (`"Test SDF Network ; September 2015"`). If mismatched (e.g., `PUBLIC` Mainnet), block payment actions and ask the user to switch Freighter to Testnet.

### Step 3 — Pre-Flight Account & Trustline Check (`POST /api/stellar/accounts/check`)
- **Headers:** `Authorization: Bearer <jwt>`, `x-workspace-id: <workspaceUuid>`
- **Body:** `{ "sourceWallet": "<G...>", "destinationWallet": "<vendorG...>", "amount": "25.00" }`
- Use returned `ready: boolean` and `issues: string[]` to guide the user cleanly if Friendbot XLM, Circle Testnet USDC balance, or destination trustline is missing.

### Step 4 — Prepare Unsigned Payment (`POST /api/payments/:invoiceId/prepare`)
- **Headers:** `Authorization: Bearer <jwt>`, `x-workspace-id: <workspaceUuid>`, `Idempotency-Key: <clientUuid>`
- **Body:** `{ "sourceWallet": "<connectedFreighterAddress>" }`
- **Response (`201 Created` or `200 OK` on idempotent replay):**
  - `data.payment.id` (Payment UUID)
  - `data.payment.unsignedXdr` (Base64 unsigned transaction XDR)
  - `data.payment.preparedTxHash` (Expected transaction hash)
  - `data.payment.networkPassphrase` (`"Test SDF Network ; September 2015"`)
  - `data.payment.expiresAt` (ISO timestamp; prompt re-prepare if expired before signing)

### Step 5 — Sign Transaction in Freighter (Non-Custodial)
- Re-verify `getAddress()` and `getNetworkDetails()` immediately before signing (guards against mid-flow account switching or network switch).
- Call:
  ```ts
  const signed = await signTransaction(payment.unsignedXdr, {
    networkPassphrase: payment.networkPassphrase,
    address: sourceWallet,
  });
  ```
- Handle user cancellation (`signed.error`) cleanly without marking the invoice failed or resetting approval.

### Step 6 — Submit Signed XDR (`POST /api/payments/:paymentId/submit`)
- **Headers:** `Authorization: Bearer <jwt>`, `x-workspace-id: <workspaceUuid>`
- **Body:** `{ "signedXdr": signed.signedTxXdr }`
- **Expected Statuses:**
  - `200 OK`: `data.status === 'SUBMITTED'` with `data.transactionHash` (submitted to Testnet; proceed to Step 7 verification).
  - `202 Accepted`: `data.status === 'RECONCILIATION_REQUIRED'` (ambiguous network timeout; poll Step 7 verification rather than re-submitting).
  - `409 Conflict` / `422 Unprocessable Entity`: Display actionable backend error code (`PAYMENT_EXPIRED`, `TX_SIGNATURE_INVALID`, `DESTINATION_MISMATCH`, `AMOUNT_MISMATCH`, `op_underfunded`, etc.).

### Step 7 — Verify Actual On-Chain Settlement (`GET /api/payments/:id/verify`)
- **Headers:** `Authorization: Bearer <jwt>`, `x-workspace-id: <workspaceUuid>`
- Poll on a bounded interval (e.g., every 3–5 seconds up to `txTimeoutSeconds`) until `data.payment.status` reaches a terminal state:
  - `CONFIRMED` (`data.verification.verified === true`, `data.payment.ledger > 0`, `data.payment.transactionHash`, `data.payment.receiptData`) → display verified settlement badge and Stellar Explorer Testnet link.
  - `FAILED` / `EXPIRED` / `RECONCILIATION_REQUIRED` → stop polling and show `data.payment.failureReason`.

---

## 5. Reference TypeScript Wallet Service (`freighterWallet.ts`)

```ts
import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';

export interface WalletSession {
  publicKey: string;
  network: string;
  networkPassphrase: string;
}

export async function connectFreighterTestnet(expectedPassphrase: string): Promise<WalletSession> {
  const conn = await isConnected();
  if (!conn.isConnected) {
    throw new Error('Freighter wallet extension is not installed or enabled.');
  }

  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error(access.error ?? 'Wallet connection was rejected by the user.');
  }

  const net = await getNetworkDetails();
  if (net.error) {
    throw new Error(net.error);
  }
  if (net.networkPassphrase !== expectedPassphrase) {
    throw new Error(
      `Wrong Stellar network selected (${net.network}). Switch Freighter to Stellar Testnet.`,
    );
  }

  return {
    publicKey: access.address,
    network: net.network,
    networkPassphrase: net.networkPassphrase,
  };
}

export async function executeInvoicePaymentFlow(params: {
  apiBaseUrl: string;
  jwt: string;
  workspaceId: string;
  invoiceId: string;
  idempotencyKey: string;
}) {
  const headers = {
    Authorization: `Bearer ${params.jwt}`,
    'x-workspace-id': params.workspaceId,
    'Content-Type': 'application/json',
  };

  const cfgRes = await fetch(`${params.apiBaseUrl}/api/stellar/config`, { headers });
  const cfgJson = await cfgRes.json();
  if (!cfgRes.ok) throw new Error(cfgJson?.error?.message ?? 'Failed to load Stellar config');

  const wallet = await connectFreighterTestnet(cfgJson.data.networkPassphrase);

  const prepRes = await fetch(`${params.apiBaseUrl}/api/payments/${params.invoiceId}/prepare`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': params.idempotencyKey },
    body: JSON.stringify({ sourceWallet: wallet.publicKey }),
  });
  const prepJson = await prepRes.json();
  if (!prepRes.ok) throw new Error(prepJson?.error?.message ?? 'Payment preparation failed');

  const { payment } = prepJson.data;

  // Guard against account switching before requesting signature
  const currentAddr = await getAddress();
  if (currentAddr.error || currentAddr.address !== wallet.publicKey) {
    throw new Error('Active Freighter account changed. Reconnect and re-prepare payment.');
  }

  const signed = await signTransaction(payment.unsignedXdr, {
    networkPassphrase: payment.networkPassphrase,
    address: wallet.publicKey,
  });
  if (signed.error || !signed.signedTxXdr) {
    throw new Error(signed.error ?? 'Transaction signing was declined in Freighter.');
  }

  const subRes = await fetch(`${params.apiBaseUrl}/api/payments/${payment.id}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ signedXdr: signed.signedTxXdr }),
  });
  const subJson = await subRes.json();
  if (!subRes.ok && subRes.status !== 202) {
    throw new Error(subJson?.error?.message ?? 'Transaction submission failed');
  }

  // Retrieve independent blockchain verification from backend
  const verifyRes = await fetch(`${params.apiBaseUrl}/api/payments/${payment.id}/verify`, {
    headers,
  });
  const verifyJson = await verifyRes.json();
  if (!verifyRes.ok) throw new Error(verifyJson?.error?.message ?? 'Verification check failed');

  return verifyJson.data; // { payment, verification }
}
```
