export interface StellarSignerInfo {
  key: string;
  weight: number;
  type: string;
}

export interface StellarAccountThresholds {
  low: number;
  med: number;
  high: number;
}

export interface UsdcTrustlineStatus {
  exists: boolean;
  isAuthorized: boolean;
  balanceBaseUnits: bigint;
  availableToSendBaseUnits: bigint;
  availableToReceiveBaseUnits: bigint;
}

export interface StellarAccountSnapshot {
  publicKey: string;
  exists: boolean;
  sequenceNumber: string;
  xlmBalanceBaseUnits: bigint;
  xlmAvailableForFeeBaseUnits: bigint;
  usdcTrustline: UsdcTrustlineStatus;
  signers: StellarSignerInfo[];
  thresholds: StellarAccountThresholds;
}

export type StellarSubmitOutcome =
  | {
      outcome: 'SUBMITTED';
      hash: string;
      ledger: number;
      successful: boolean;
    }
  | {
      outcome: 'REJECTED';
      code: string;
      message: string;
      resultCodes?: {
        transaction?: string;
        operations?: string[];
      };
    }
  | {
      outcome: 'AMBIGUOUS_TIMEOUT';
      message: string;
    };

export interface VerifiedLedgerPaymentOp {
  type: string;
  from: string;
  to: string;
  assetCode: string;
  assetIssuer: string;
  amountBaseUnits: bigint;
}

export interface StellarLedgerTransactionResult {
  found: boolean;
  successful: boolean;
  hash: string;
  ledger: number | null;
  createdAt: string | null;
  feeCharged: string | null;
  sourceAccount: string | null;
  operations: VerifiedLedgerPaymentOp[];
}

export interface StellarGateway {
  verifyConfiguredUsdcAsset(): Promise<{ verified: boolean; assetCode: string; issuer: string }>;
  loadAccountSnapshot(publicKey: string): Promise<StellarAccountSnapshot>;
  fetchSuggestedFeeBaseUnits(): Promise<number>;
  submitSignedTransaction(signedXdr: string): Promise<StellarSubmitOutcome>;
  verifyTransactionOnLedger(txHash: string): Promise<StellarLedgerTransactionResult>;
}
