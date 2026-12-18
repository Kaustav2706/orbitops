import { Keypair, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';
import { stellarConfig } from '../../config/stellar.config.js';
import { BadRequestError } from '../../utils/errors.js';
import { parseAmountToBaseUnits } from '../../utils/money.js';
import type {
  StellarAccountThresholds,
  StellarLedgerTransactionResult,
  StellarSignerInfo,
} from './stellar.types.js';

export interface ExpectedPaymentIntent {
  sourceWallet: string;
  destination: string;
  asset: string;
  assetIssuer: string;
  amountBaseUnits: bigint;
  sequenceNumber: string;
  maxFeeBaseUnits: number;
  preparedTxHash: string;
  expiresAt: Date;
}

export function verifySignedTransactionIntent(params: {
  signedXdr: string;
  intent: ExpectedPaymentIntent;
  sourceSigners?: StellarSignerInfo[];
  sourceThresholds?: StellarAccountThresholds;
  nowSeconds?: number;
}): { txHash: string } {
  let parsed: ReturnType<typeof TransactionBuilder.fromXDR>;
  try {
    parsed = TransactionBuilder.fromXDR(params.signedXdr, stellarConfig.networkPassphrase);
  } catch {
    throw new BadRequestError(
      'Invalid transaction XDR or mismatched Stellar network passphrase',
      'INVALID_TRANSACTION_XDR',
    );
  }

  if (!(parsed instanceof Transaction)) {
    throw new BadRequestError(
      'FeeBump or non-standard transactions are not permitted',
      'UNEXPECTED_TRANSACTION_TYPE',
    );
  }

  const { intent } = params;
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (parsed.networkPassphrase !== stellarConfig.networkPassphrase) {
    throw new BadRequestError(
      'Transaction network passphrase does not match Stellar Testnet',
      'NETWORK_MISMATCH',
    );
  }

  if (parsed.source !== intent.sourceWallet) {
    throw new BadRequestError(
      'Transaction source account does not match prepared source wallet',
      'SOURCE_ACCOUNT_MISMATCH',
    );
  }

  if (parsed.sequence !== intent.sequenceNumber) {
    throw new BadRequestError(
      'Transaction sequence number does not match prepared transaction',
      'SEQUENCE_NUMBER_MISMATCH',
    );
  }

  const txFee = Number(parsed.fee);
  if (!Number.isFinite(txFee) || txFee <= 0 || txFee > intent.maxFeeBaseUnits) {
    throw new BadRequestError(
      'Transaction fee exceeds prepared maximum fee bound',
      'FEE_BOUND_EXCEEDED',
    );
  }

  if (!parsed.timeBounds) {
    throw new BadRequestError('Transaction must include time bounds', 'MISSING_TIME_BOUNDS');
  }

  const maxTime = Number(parsed.timeBounds.maxTime);
  if (!Number.isFinite(maxTime) || maxTime <= 0 || maxTime <= nowSeconds) {
    throw new BadRequestError('Signed transaction time bounds have expired', 'TRANSACTION_EXPIRED');
  }

  if (intent.expiresAt.getTime() <= nowSeconds * 1000) {
    throw new BadRequestError('Prepared payment window has expired', 'PAYMENT_EXPIRED');
  }

  if (parsed.operations.length !== 1) {
    throw new BadRequestError(
      'Transaction must contain exactly one payment operation',
      'UNEXPECTED_OPERATION_COUNT',
    );
  }

  const op = parsed.operations[0];
  if (!op || op.type !== 'payment') {
    throw new BadRequestError(
      'Transaction operation must be a Classic payment operation',
      'UNEXPECTED_OPERATION_TYPE',
    );
  }

  if (op.source && op.source !== intent.sourceWallet) {
    throw new BadRequestError(
      'Operation source account overrides prepared source wallet',
      'OPERATION_SOURCE_MISMATCH',
    );
  }

  if (op.destination !== intent.destination) {
    throw new BadRequestError(
      'Payment destination does not match approved vendor wallet',
      'DESTINATION_TAMPERED',
    );
  }

  if (
    op.asset.isNative() ||
    op.asset.getCode() !== intent.asset ||
    op.asset.getIssuer() !== intent.assetIssuer
  ) {
    throw new BadRequestError(
      'Payment asset or issuer does not match configured Stellar Testnet USDC asset',
      'ASSET_TAMPERED',
    );
  }

  const opAmountBaseUnits = parseAmountToBaseUnits(op.amount);
  if (opAmountBaseUnits !== intent.amountBaseUnits) {
    throw new BadRequestError(
      'Payment amount does not match approved invoice amount',
      'AMOUNT_TAMPERED',
    );
  }

  const txHashBuffer = parsed.hash();
  const txHashHex = txHashBuffer.toString('hex');
  if (txHashHex !== intent.preparedTxHash) {
    throw new BadRequestError(
      'Signed transaction payload differs from prepared transaction envelope',
      'TRANSACTION_TAMPERED',
    );
  }

  if (parsed.signatures.length === 0) {
    throw new BadRequestError('Transaction has no wallet signatures', 'MISSING_SIGNATURE');
  }

  // Verify cryptographic Ed25519 signatures against source account signers & medium threshold.
  if (params.sourceSigners && params.sourceThresholds) {
    const requiredWeight = Math.max(1, params.sourceThresholds.med);
    const verifiedSigners = new Set<string>();
    let totalWeight = 0;

    for (const sig of parsed.signatures) {
      const sigHint = sig.hint();
      const signatureBytes = sig.signature();

      for (const signer of params.sourceSigners) {
        if (signer.type !== 'ed25519_public_key' || verifiedSigners.has(signer.key)) {
          continue;
        }
        try {
          const kp = Keypair.fromPublicKey(signer.key);
          const keyHint = kp.rawPublicKey().subarray(-4);
          if (!keyHint.equals(sigHint)) {
            continue;
          }
          if (kp.verify(txHashBuffer, signatureBytes)) {
            verifiedSigners.add(signer.key);
            totalWeight += signer.weight;
          }
        } catch {
          // Ignore malformed signer key and continue checking remaining signers.
        }
      }
    }

    if (verifiedSigners.size === 0 || totalWeight < requiredWeight) {
      throw new BadRequestError(
        'Transaction signature is invalid or does not satisfy source account signing threshold',
        'INVALID_SIGNATURE',
      );
    }
  }

  return { txHash: txHashHex };
}

export function verifyConfirmedLedgerTransaction(params: {
  ledgerTx: StellarLedgerTransactionResult;
  expected: {
    sourceWallet: string;
    destination: string;
    asset: string;
    assetIssuer: string;
    amountBaseUnits: bigint;
  };
}): { verified: boolean; reason?: string } {
  const { ledgerTx, expected } = params;
  if (!ledgerTx.found) {
    return { verified: false, reason: 'Transaction not found on Stellar Testnet' };
  }
  if (!ledgerTx.successful) {
    return { verified: false, reason: 'Transaction failed on Stellar ledger' };
  }
  if (ledgerTx.sourceAccount !== expected.sourceWallet) {
    return { verified: false, reason: 'Ledger transaction source account mismatch' };
  }
  if (ledgerTx.operations.length !== 1) {
    return { verified: false, reason: 'Ledger transaction operation count mismatch' };
  }

  const op = ledgerTx.operations[0];
  if (!op || op.type !== 'payment') {
    return { verified: false, reason: 'Ledger operation is not a payment' };
  }
  if (op.from !== expected.sourceWallet || op.to !== expected.destination) {
    return { verified: false, reason: 'Ledger payment sender or recipient mismatch' };
  }
  if (op.assetCode !== expected.asset || op.assetIssuer !== expected.assetIssuer) {
    return { verified: false, reason: 'Ledger payment asset or issuer mismatch' };
  }
  if (op.amountBaseUnits !== expected.amountBaseUnits) {
    return { verified: false, reason: 'Ledger payment amount mismatch' };
  }

  return { verified: true };
}
