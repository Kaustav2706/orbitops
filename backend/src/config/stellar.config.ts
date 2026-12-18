import { Asset, Networks, StrKey } from '@stellar/stellar-sdk';
import { env } from './env.js';

export interface StellarConfig {
  network: 'testnet';
  rpcUrl: string;
  horizonUrl: string;
  networkPassphrase: string;
  usdcAssetCode: 'USDC';
  usdcIssuer: string;
  usdcAssetId: string;
  usdcAsset: Asset;
  txTimeoutSeconds: number;
  maxFeeBaseUnits: number;
  httpTimeoutMs: number;
  confirmPollIntervalMs: number;
  confirmMaxAttempts: number;
  confirmationWorkerEnabled: boolean;
}

export function getStellarConfig(): StellarConfig {
  if (!StrKey.isValidEd25519PublicKey(env.STELLAR_USDC_ISSUER)) {
    throw new Error('Invalid STELLAR_USDC_ISSUER public key configuration');
  }

  return {
    network: env.STELLAR_NETWORK,
    rpcUrl: env.STELLAR_RPC_URL,
    horizonUrl: env.STELLAR_HORIZON_URL,
    networkPassphrase: Networks.TESTNET,
    usdcAssetCode: env.STELLAR_USDC_ASSET_CODE,
    usdcIssuer: env.STELLAR_USDC_ISSUER,
    usdcAssetId: env.STELLAR_USDC_ASSET_ID,
    usdcAsset: new Asset(env.STELLAR_USDC_ASSET_CODE, env.STELLAR_USDC_ISSUER),
    txTimeoutSeconds: env.STELLAR_TX_TIMEOUT_SECONDS,
    maxFeeBaseUnits: env.STELLAR_MAX_FEE_BASE_UNITS,
    httpTimeoutMs: env.STELLAR_HTTP_TIMEOUT_MS,
    confirmPollIntervalMs: env.STELLAR_CONFIRM_POLL_INTERVAL_MS,
    confirmMaxAttempts: env.STELLAR_CONFIRM_MAX_ATTEMPTS,
    confirmationWorkerEnabled:
      env.NODE_ENV !== 'test' && env.STELLAR_CONFIRMATION_WORKER_ENABLED === 'true',
  };
}

export const stellarConfig: StellarConfig = getStellarConfig();
