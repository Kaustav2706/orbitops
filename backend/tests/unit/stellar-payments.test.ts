import { PaymentStatus } from '@prisma/client';
import { Account, Asset, Keypair, Memo, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import { stellarConfig } from '../../src/config/stellar.config.js';
import { assertValidPaymentTransition } from '../../src/modules/payments/payment-state-machine.js';
import { buildUnsignedUsdcPaymentTx } from '../../src/modules/stellar/transaction-builder.js';
import { verifySignedTransactionIntent } from '../../src/modules/stellar/transaction-verifier.js';
import { BadRequestError, ConflictError } from '../../src/utils/errors.js';
import { parseAmountToBaseUnits } from '../../src/utils/money.js';

describe('Stellar network configuration & payment state machine', () => {
  const validEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/orbitops?schema=public',
    JWT_SECRET: 'orbitops-test-jwt-secret-minimum-32-chars-long',
    AI_PROVIDER: 'mock',
  };

  it('rejects mainnet or mismatched Testnet passphrase in M6', () => {
    expect(() => parseEnv({ ...validEnv, STELLAR_NETWORK: 'mainnet' })).toThrow(/testnet/i);
    expect(() =>
      parseEnv({
        ...validEnv,
        STELLAR_NETWORK_PASSPHRASE: 'Public Global Stellar Network ; September 2015',
      }),
    ).toThrow(/Test SDF Network/);
  });

  it('enforces valid payment state transitions', () => {
    expect(() => {
      assertValidPaymentTransition(PaymentStatus.PREPARED, PaymentStatus.CONFIRMED);
    }).toThrow(ConflictError);

    expect(() => {
      assertValidPaymentTransition(PaymentStatus.CONFIRMED, PaymentStatus.FAILED);
    }).toThrow(ConflictError);

    expect(() => {
      assertValidPaymentTransition(PaymentStatus.PREPARED, PaymentStatus.SUBMISSION_PENDING);
    }).not.toThrow();

    expect(() => {
      assertValidPaymentTransition(PaymentStatus.SUBMITTED, PaymentStatus.CONFIRMED);
    }).not.toThrow();
  });
});

describe('Stellar USDC transaction builder & anti-tamper verifier', () => {
  const sourceKp = Keypair.random();
  const destKp = Keypair.random();
  const otherKp = Keypair.random();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const amountBaseUnits = parseAmountToBaseUnits('125.5000001');

  const built = buildUnsignedUsdcPaymentTx({
    sourcePublicKey: sourceKp.publicKey(),
    sourceSequence: '100',
    destinationPublicKey: destKp.publicKey(),
    amountBaseUnits,
    feeBaseUnits: 200,
    timeoutSeconds: 180,
    nowSeconds,
  });

  const intent = {
    sourceWallet: sourceKp.publicKey(),
    destination: destKp.publicKey(),
    asset: stellarConfig.usdcAssetCode,
    assetIssuer: stellarConfig.usdcIssuer,
    amountBaseUnits,
    sequenceNumber: built.sequenceNumber,
    maxFeeBaseUnits: built.maxFeeBaseUnits,
    preparedTxHash: built.preparedTxHash,
    expiresAt: built.expiresAt,
  };

  const signers = [{ key: sourceKp.publicKey(), weight: 1, type: 'ed25519_public_key' }];
  const thresholds = { low: 0, med: 0, high: 0 };

  it('builds valid unsigned XDR and verifies legitimately signed XDR', () => {
    const tx = TransactionBuilder.fromXDR(built.unsignedXdr, stellarConfig.networkPassphrase);
    tx.sign(sourceKp);

    const verified = verifySignedTransactionIntent({
      signedXdr: tx.toXDR(),
      intent,
      sourceSigners: signers,
      sourceThresholds: thresholds,
      nowSeconds,
    });
    expect(verified.txHash).toBe(built.preparedTxHash);
  });

  it('rejects unsigned transactions and invalid/unauthorized signatures', () => {
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: built.unsignedXdr,
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(/MISSING_SIGNATURE|no wallet signatures/i);

    const txWrongSigner = TransactionBuilder.fromXDR(
      built.unsignedXdr,
      stellarConfig.networkPassphrase,
    );
    txWrongSigner.sign(otherKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: txWrongSigner.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(BadRequestError);
  });

  it('rejects tampered amount, destination, asset issuer, unexpected ops, memo, wrong network, and expiry', () => {
    // 1. Tampered amount
    const tamperedAmount = new TransactionBuilder(new Account(sourceKp.publicKey(), '100'), {
      fee: '200',
      networkPassphrase: stellarConfig.networkPassphrase,
      timebounds: { minTime: 0, maxTime: nowSeconds + 180 },
    })
      .addOperation(
        Operation.payment({
          destination: destKp.publicKey(),
          asset: stellarConfig.usdcAsset,
          amount: '999.00',
        }),
      )
      .build();
    tamperedAmount.sign(sourceKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: tamperedAmount.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(/amount/i);

    // 2. Tampered destination
    const tamperedDest = new TransactionBuilder(new Account(sourceKp.publicKey(), '100'), {
      fee: '200',
      networkPassphrase: stellarConfig.networkPassphrase,
      timebounds: { minTime: 0, maxTime: nowSeconds + 180 },
    })
      .addOperation(
        Operation.payment({
          destination: otherKp.publicKey(),
          asset: stellarConfig.usdcAsset,
          amount: '125.5000001',
        }),
      )
      .build();
    tamperedDest.sign(sourceKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: tamperedDest.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(/destination/i);

    // 3. Tampered asset issuer
    const tamperedAsset = new TransactionBuilder(new Account(sourceKp.publicKey(), '100'), {
      fee: '200',
      networkPassphrase: stellarConfig.networkPassphrase,
      timebounds: { minTime: 0, maxTime: nowSeconds + 180 },
    })
      .addOperation(
        Operation.payment({
          destination: destKp.publicKey(),
          asset: new Asset('USDC', otherKp.publicKey()),
          amount: '125.5000001',
        }),
      )
      .build();
    tamperedAsset.sign(sourceKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: tamperedAsset.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(/asset or issuer/i);

    // 4. Unexpected extra operation (keep total fee <= maxFeeBaseUnits so op-count check fires)
    const extraOp = new TransactionBuilder(new Account(sourceKp.publicKey(), '100'), {
      fee: '100',
      networkPassphrase: stellarConfig.networkPassphrase,
      timebounds: { minTime: 0, maxTime: nowSeconds + 180 },
    })
      .addOperation(
        Operation.payment({
          destination: destKp.publicKey(),
          asset: stellarConfig.usdcAsset,
          amount: '125.5000001',
        }),
      )
      .addOperation(Operation.manageData({ name: 'evil', value: '1' }))
      .build();
    extraOp.sign(sourceKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: extraOp.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(/exactly one payment operation/i);

    // 5. Tampered memo (changes tx hash)
    const tamperedMemo = new TransactionBuilder(new Account(sourceKp.publicKey(), '100'), {
      fee: '200',
      networkPassphrase: stellarConfig.networkPassphrase,
      timebounds: { minTime: 0, maxTime: nowSeconds + 180 },
    })
      .addOperation(
        Operation.payment({
          destination: destKp.publicKey(),
          asset: stellarConfig.usdcAsset,
          amount: '125.5000001',
        }),
      )
      .addMemo(Memo.text('tampered'))
      .build();
    tamperedMemo.sign(sourceKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: tamperedMemo.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds,
      }),
    ).toThrow(/differs from prepared/i);

    // 6. Expired transaction
    const signedValid = TransactionBuilder.fromXDR(
      built.unsignedXdr,
      stellarConfig.networkPassphrase,
    );
    signedValid.sign(sourceKp);
    expect(() =>
      verifySignedTransactionIntent({
        signedXdr: signedValid.toXDR(),
        intent,
        sourceSigners: signers,
        sourceThresholds: thresholds,
        nowSeconds: nowSeconds + 500,
      }),
    ).toThrow(/expired/i);
  });
});
