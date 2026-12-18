import { Horizon, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';
import { stellarConfig } from '../../config/stellar.config.js';
import { BadRequestError, ServiceUnavailableError } from '../../utils/errors.js';
import { parseAmountToBaseUnits } from '../../utils/money.js';
import type {
  StellarAccountSnapshot,
  StellarGateway,
  StellarLedgerTransactionResult,
  StellarSubmitOutcome,
  VerifiedLedgerPaymentOp,
} from './stellar.types.js';

const BASE_RESERVE_UNITS = 5_000_000n; // 0.5 XLM in base units

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new ServiceUnavailableError(
          `${label} timed out after ${timeoutMs.toString()}ms`,
          'STELLAR_NETWORK_TIMEOUT',
        ),
      );
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
  });
}

function getHttpStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const response = (err as { response?: { status?: unknown } }).response;
    if (response && typeof response.status === 'number') {
      return response.status;
    }
  }
  return undefined;
}

function extractHorizonResultCodes(err: unknown): {
  transaction?: string;
  operations?: string[];
} {
  if (typeof err !== 'object' || err === null || !('response' in err)) {
    return {};
  }
  const data = (
    err as {
      response?: {
        data?: {
          extras?: {
            result_codes?: {
              transaction?: string;
              operations?: string[];
            };
          };
        };
      };
    }
  ).response?.data;

  return data?.extras?.result_codes ?? {};
}

function mapHorizonRejectionCode(resultCodes: { transaction?: string; operations?: string[] }): {
  code: string;
  message: string;
} {
  const txCode = resultCodes.transaction ?? '';
  const opCodes = resultCodes.operations ?? [];

  if (opCodes.includes('op_underfunded')) {
    return {
      code: 'INSUFFICIENT_USDC_BALANCE',
      message: 'Source Stellar account has insufficient USDC balance for this payment',
    };
  }
  if (opCodes.includes('op_no_trust')) {
    return {
      code: 'MISSING_DESTINATION_TRUSTLINE',
      message: 'Destination Stellar account does not have an active USDC trustline',
    };
  }
  if (opCodes.includes('op_no_destination')) {
    return {
      code: 'DESTINATION_ACCOUNT_NOT_FOUND',
      message: 'Destination Stellar account does not exist on Stellar Testnet',
    };
  }
  if (opCodes.includes('op_not_authorized')) {
    return {
      code: 'DESTINATION_TRUSTLINE_UNAUTHORIZED',
      message: 'Destination USDC trustline is not authorized',
    };
  }
  if (txCode === 'tx_bad_seq') {
    return {
      code: 'STALE_SEQUENCE_NUMBER',
      message: 'Account sequence number changed; prepare a fresh payment transaction',
    };
  }
  if (txCode === 'tx_bad_auth' || txCode === 'tx_bad_auth_extra') {
    return {
      code: 'INVALID_TRANSACTION_SIGNATURE',
      message: 'Stellar rejected the transaction signature(s)',
    };
  }
  if (txCode === 'tx_insufficient_balance') {
    return {
      code: 'INSUFFICIENT_XLM_FOR_FEES',
      message: 'Source Stellar account lacks sufficient XLM above reserve to pay transaction fees',
    };
  }
  if (txCode === 'tx_too_late') {
    return {
      code: 'TRANSACTION_EXPIRED',
      message: 'Transaction time bounds expired before inclusion',
    };
  }

  return {
    code: 'STELLAR_TX_REJECTED',
    message: `Stellar rejected transaction (${txCode || 'unknown'}${opCodes.length ? `: ${opCodes.join(',')}` : ''})`,
  };
}

export class HorizonStellarGateway implements StellarGateway {
  private readonly server: Horizon.Server;
  private assetVerifiedAt: number | null = null;

  constructor(horizonUrl: string = stellarConfig.horizonUrl) {
    this.server = new Horizon.Server(horizonUrl, {
      appName: 'orbitops-backend',
      appVersion: '0.1.0',
    });
  }

  public async verifyConfiguredUsdcAsset(): Promise<{
    verified: boolean;
    assetCode: string;
    issuer: string;
  }> {
    // Re-verify periodically (every 5 minutes) against live Horizon Testnet
    if (this.assetVerifiedAt !== null && Date.now() - this.assetVerifiedAt < 5 * 60 * 1000) {
      return {
        verified: true,
        assetCode: stellarConfig.usdcAssetCode,
        issuer: stellarConfig.usdcIssuer,
      };
    }

    try {
      const response = await withTimeout(
        this.server
          .assets()
          .forCode(stellarConfig.usdcAssetCode)
          .forIssuer(stellarConfig.usdcIssuer)
          .limit(1)
          .call(),
        stellarConfig.httpTimeoutMs,
        'Horizon asset verification',
      );

      if (response.records.length === 0) {
        throw new ServiceUnavailableError(
          `Configured asset ${stellarConfig.usdcAssetCode}:${stellarConfig.usdcIssuer} was not found on Stellar ${stellarConfig.network}`,
          'STELLAR_ASSET_NOT_FOUND',
        );
      }

      this.assetVerifiedAt = Date.now();
      return {
        verified: true,
        assetCode: stellarConfig.usdcAssetCode,
        issuer: stellarConfig.usdcIssuer,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableError) {
        throw error;
      }
      throw new ServiceUnavailableError(
        'Unable to verify USDC asset configuration on Stellar Testnet',
        'STELLAR_NETWORK_UNAVAILABLE',
      );
    }
  }

  public async loadAccountSnapshot(publicKey: string): Promise<StellarAccountSnapshot> {
    let account: Horizon.AccountResponse;
    try {
      account = await withTimeout(
        this.server.loadAccount(publicKey),
        stellarConfig.httpTimeoutMs,
        'Horizon loadAccount',
      );
    } catch (error) {
      if (getHttpStatus(error) === 404) {
        return {
          publicKey,
          exists: false,
          sequenceNumber: '0',
          xlmBalanceBaseUnits: 0n,
          xlmAvailableForFeeBaseUnits: 0n,
          usdcTrustline: {
            exists: false,
            isAuthorized: false,
            balanceBaseUnits: 0n,
            availableToSendBaseUnits: 0n,
            availableToReceiveBaseUnits: 0n,
          },
          signers: [],
          thresholds: { low: 0, med: 0, high: 0 },
        };
      }
      if (error instanceof ServiceUnavailableError) {
        throw error;
      }
      throw new ServiceUnavailableError(
        'Failed to load account from Stellar Testnet',
        'STELLAR_NETWORK_UNAVAILABLE',
      );
    }

    let xlmBalanceBaseUnits = 0n;
    let xlmSellingLiabilities = 0n;
    let usdcTrustline = {
      exists: false,
      isAuthorized: false,
      balanceBaseUnits: 0n,
      availableToSendBaseUnits: 0n,
      availableToReceiveBaseUnits: 0n,
    };

    for (const balanceLine of account.balances) {
      if (balanceLine.asset_type === 'native') {
        xlmBalanceBaseUnits = parseAmountToBaseUnits(balanceLine.balance);
        xlmSellingLiabilities = parseAmountToBaseUnits(balanceLine.selling_liabilities || '0');
      } else if (
        (balanceLine.asset_type === 'credit_alphanum4' ||
          balanceLine.asset_type === 'credit_alphanum12') &&
        balanceLine.asset_code === stellarConfig.usdcAssetCode &&
        balanceLine.asset_issuer === stellarConfig.usdcIssuer
      ) {
        const balance = parseAmountToBaseUnits(balanceLine.balance);
        const limit = parseAmountToBaseUnits(balanceLine.limit);
        const selling = parseAmountToBaseUnits(balanceLine.selling_liabilities || '0');
        const buying = parseAmountToBaseUnits(balanceLine.buying_liabilities || '0');
        const availableSend = balance > selling ? balance - selling : 0n;
        const availableReceive = limit > balance + buying ? limit - balance - buying : 0n;

        usdcTrustline = {
          exists: true,
          isAuthorized: balanceLine.is_authorized,
          balanceBaseUnits: balance,
          availableToSendBaseUnits: availableSend,
          availableToReceiveBaseUnits: availableReceive,
        };
      }
    }

    const rawRecord = account as unknown as {
      num_sponsoring?: number;
      num_sponsored?: number;
    };
    const subentryCount = BigInt(account.subentry_count);
    const numSponsoring = BigInt(rawRecord.num_sponsoring ?? 0);
    const numSponsored = BigInt(rawRecord.num_sponsored ?? 0);
    const reserveCount = 2n + subentryCount + numSponsoring - numSponsored;
    const minReserve = (reserveCount > 2n ? reserveCount : 2n) * BASE_RESERVE_UNITS;
    const lockedXlm = minReserve + xlmSellingLiabilities;
    const xlmAvailableForFeeBaseUnits =
      xlmBalanceBaseUnits > lockedXlm ? xlmBalanceBaseUnits - lockedXlm : 0n;

    return {
      publicKey,
      exists: true,
      sequenceNumber: account.sequenceNumber(),
      xlmBalanceBaseUnits,
      xlmAvailableForFeeBaseUnits,
      usdcTrustline,
      signers: account.signers.map((s) => ({
        key: s.key,
        weight: s.weight,
        type: s.type,
      })),
      thresholds: {
        low: account.thresholds.low_threshold,
        med: account.thresholds.med_threshold,
        high: account.thresholds.high_threshold,
      },
    };
  }

  public async fetchSuggestedFeeBaseUnits(): Promise<number> {
    try {
      const baseFee = await withTimeout(
        this.server.fetchBaseFee(),
        stellarConfig.httpTimeoutMs,
        'Horizon fetchBaseFee',
      );
      if (baseFee > stellarConfig.maxFeeBaseUnits) {
        throw new BadRequestError(
          `Network base fee (${baseFee.toString()}) exceeds configured maximum fee (${stellarConfig.maxFeeBaseUnits.toString()})`,
          'MAX_FEE_EXCEEDED',
        );
      }
      return baseFee;
    } catch (error) {
      if (error instanceof BadRequestError || error instanceof ServiceUnavailableError) {
        throw error;
      }
      throw new ServiceUnavailableError(
        'Failed to fetch transaction fee from Stellar Testnet',
        'STELLAR_NETWORK_UNAVAILABLE',
      );
    }
  }

  public async submitSignedTransaction(signedXdr: string): Promise<StellarSubmitOutcome> {
    const tx = TransactionBuilder.fromXDR(signedXdr, stellarConfig.networkPassphrase);
    if (!(tx instanceof Transaction)) {
      return {
        outcome: 'REJECTED',
        code: 'UNSUPPORTED_TRANSACTION_TYPE',
        message: 'Only standard Stellar transactions are supported',
      };
    }

    try {
      const res = await withTimeout(
        this.server.submitTransaction(tx),
        stellarConfig.httpTimeoutMs,
        'Horizon submitTransaction',
      );
      return {
        outcome: 'SUBMITTED',
        hash: res.hash,
        ledger: res.ledger,
        successful: res.successful,
      };
    } catch (error) {
      const status = getHttpStatus(error);
      if (status === 400) {
        const resultCodes = extractHorizonResultCodes(error);
        const mapped = mapHorizonRejectionCode(resultCodes);
        return {
          outcome: 'REJECTED',
          code: mapped.code,
          message: mapped.message,
          resultCodes,
        };
      }

      if (status === 504 || error instanceof ServiceUnavailableError) {
        return {
          outcome: 'AMBIGUOUS_TIMEOUT',
          message: 'Horizon submission timed out; network reconciliation required',
        };
      }

      return {
        outcome: 'AMBIGUOUS_TIMEOUT',
        message: 'Stellar submission outcome was ambiguous; network reconciliation required',
      };
    }
  }

  public async verifyTransactionOnLedger(txHash: string): Promise<StellarLedgerTransactionResult> {
    try {
      const tx = await withTimeout(
        this.server.transactions().transaction(txHash).call(),
        stellarConfig.httpTimeoutMs,
        'Horizon getTransaction',
      );

      const opsPage = await withTimeout(
        this.server.operations().forTransaction(txHash).limit(20).call(),
        stellarConfig.httpTimeoutMs,
        'Horizon getTransactionOperations',
      );

      const operations: VerifiedLedgerPaymentOp[] = [];
      for (const op of opsPage.records) {
        if (op.type === Horizon.HorizonApi.OperationResponseType.payment) {
          const assetCode = op.asset_type === 'native' ? 'XLM' : (op.asset_code ?? '');
          const assetIssuer = op.asset_type === 'native' ? '' : (op.asset_issuer ?? '');
          operations.push({
            type: op.type,
            from: op.from,
            to: op.to,
            assetCode,
            assetIssuer,
            amountBaseUnits: parseAmountToBaseUnits(op.amount),
          });
        } else {
          operations.push({
            type: op.type,
            from: op.source_account,
            to: '',
            assetCode: '',
            assetIssuer: '',
            amountBaseUnits: 0n,
          });
        }
      }

      return {
        found: true,
        successful: tx.successful,
        hash: tx.hash,
        ledger: tx.ledger_attr,
        createdAt: tx.created_at,
        feeCharged: String(tx.fee_charged),
        sourceAccount: tx.source_account,
        operations,
      };
    } catch (error) {
      if (getHttpStatus(error) === 404) {
        return {
          found: false,
          successful: false,
          hash: txHash,
          ledger: null,
          createdAt: null,
          feeCharged: null,
          sourceAccount: null,
          operations: [],
        };
      }
      if (error instanceof ServiceUnavailableError) {
        throw error;
      }
      throw new ServiceUnavailableError(
        'Failed to query transaction verification from Stellar Testnet',
        'STELLAR_NETWORK_UNAVAILABLE',
      );
    }
  }
}

export const stellarGateway: StellarGateway = new HorizonStellarGateway();
