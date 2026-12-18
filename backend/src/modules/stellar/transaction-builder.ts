import { Account, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { stellarConfig } from '../../config/stellar.config.js';
import { BadRequestError } from '../../utils/errors.js';
import { assertPositiveBaseUnits, formatBaseUnitsToDecimal } from '../../utils/money.js';
import { isValidStellarPublicKey } from '../../utils/stellar-address.js';

export interface BuildUnsignedUsdcPaymentInput {
  sourcePublicKey: string;
  sourceSequence: string;
  destinationPublicKey: string;
  amountBaseUnits: bigint;
  feeBaseUnits: number;
  timeoutSeconds?: number;
  nowSeconds?: number;
}

export interface BuiltUnsignedUsdcPayment {
  unsignedXdr: string;
  preparedTxHash: string;
  sequenceNumber: string;
  maxFeeBaseUnits: number;
  expiresAt: Date;
}

export function buildUnsignedUsdcPaymentTx(
  input: BuildUnsignedUsdcPaymentInput,
): BuiltUnsignedUsdcPayment {
  if (!isValidStellarPublicKey(input.sourcePublicKey)) {
    throw new BadRequestError('Invalid source Stellar public key', 'INVALID_SOURCE_WALLET');
  }
  if (!isValidStellarPublicKey(input.destinationPublicKey)) {
    throw new BadRequestError(
      'Invalid destination Stellar public key',
      'INVALID_DESTINATION_WALLET',
    );
  }
  assertPositiveBaseUnits(input.amountBaseUnits, 'Payment amount');

  if (input.feeBaseUnits <= 0 || input.feeBaseUnits > stellarConfig.maxFeeBaseUnits) {
    throw new BadRequestError(
      `Transaction fee (${input.feeBaseUnits.toString()}) exceeds permitted maximum (${stellarConfig.maxFeeBaseUnits.toString()})`,
      'MAX_FEE_EXCEEDED',
    );
  }

  const timeoutSeconds = input.timeoutSeconds ?? stellarConfig.txTimeoutSeconds;
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxTime = nowSeconds + timeoutSeconds;

  const account = new Account(input.sourcePublicKey, input.sourceSequence);
  const formattedAmount = formatBaseUnitsToDecimal(input.amountBaseUnits, true);

  const tx = new TransactionBuilder(account, {
    fee: input.feeBaseUnits.toString(),
    networkPassphrase: stellarConfig.networkPassphrase,
    timebounds: {
      minTime: 0,
      maxTime,
    },
  })
    .addOperation(
      Operation.payment({
        destination: input.destinationPublicKey,
        asset: stellarConfig.usdcAsset,
        amount: formattedAmount,
      }),
    )
    .build();

  return {
    unsignedXdr: tx.toXDR(),
    preparedTxHash: tx.hash().toString('hex'),
    sequenceNumber: tx.sequence,
    maxFeeBaseUnits: input.feeBaseUnits,
    expiresAt: new Date(maxTime * 1000),
  };
}
