import type { Request, Response } from 'express';
import { stellarConfig } from '../../config/stellar.config.js';
import { formatBaseUnitsToDecimal, parseAmountToBaseUnits } from '../../utils/money.js';
import { sendSuccess } from '../../utils/response.js';
import { stellarGateway } from './stellar.client.js';
import type { CheckStellarAccountInput } from './stellar.schemas.js';

export function getStellarPublicConfigHandler(_req: Request, res: Response): void {
  sendSuccess(
    res,
    {
      network: stellarConfig.network,
      networkPassphrase: stellarConfig.networkPassphrase,
      horizonUrl: stellarConfig.horizonUrl,
      rpcUrl: stellarConfig.rpcUrl,
      usdcAssetCode: stellarConfig.usdcAssetCode,
      usdcIssuer: stellarConfig.usdcIssuer,
      usdcAssetId: stellarConfig.usdcAssetId,
      txTimeoutSeconds: stellarConfig.txTimeoutSeconds,
      maxFeeBaseUnits: stellarConfig.maxFeeBaseUnits,
    },
    200,
  );
}

export async function checkStellarAccountsHandler(req: Request, res: Response): Promise<void> {
  const input = req.body as CheckStellarAccountInput;
  const requiredAmountBaseUnits = input.amount ? parseAmountToBaseUnits(input.amount) : null;

  const [assetCheck, source, destination] = await Promise.all([
    stellarGateway.verifyConfiguredUsdcAsset(),
    stellarGateway.loadAccountSnapshot(input.sourceWallet),
    input.destinationWallet
      ? stellarGateway.loadAccountSnapshot(input.destinationWallet)
      : Promise.resolve(null),
  ]);

  const requiredFeeBaseUnits = BigInt(stellarConfig.maxFeeBaseUnits);
  const issues: string[] = [];

  if (!source.exists) {
    issues.push('Source wallet does not exist on Stellar Testnet (fund via Friendbot first)');
  } else {
    if (source.xlmAvailableForFeeBaseUnits < requiredFeeBaseUnits) {
      issues.push('Source wallet lacks sufficient XLM above reserve for transaction fees');
    }
    if (!source.usdcTrustline.exists) {
      issues.push('Source wallet does not have a Stellar Testnet USDC trustline');
    } else if (!source.usdcTrustline.isAuthorized) {
      issues.push('Source wallet USDC trustline is not authorized');
    } else if (
      requiredAmountBaseUnits !== null &&
      source.usdcTrustline.availableToSendBaseUnits < requiredAmountBaseUnits
    ) {
      issues.push('Source wallet has insufficient USDC balance for this payment');
    }
  }

  if (destination) {
    if (!destination.exists) {
      issues.push('Destination vendor wallet does not exist on Stellar Testnet');
    } else if (!destination.usdcTrustline.exists) {
      issues.push('Destination vendor wallet does not have a Stellar Testnet USDC trustline');
    } else if (!destination.usdcTrustline.isAuthorized) {
      issues.push('Destination vendor USDC trustline is not authorized');
    } else if (
      requiredAmountBaseUnits !== null &&
      destination.usdcTrustline.availableToReceiveBaseUnits < requiredAmountBaseUnits
    ) {
      issues.push('Destination vendor USDC trustline limit cannot accommodate this payment');
    }
  }

  sendSuccess(
    res,
    {
      ready: issues.length === 0,
      issues,
      asset: assetCheck,
      source: {
        publicKey: source.publicKey,
        exists: source.exists,
        xlmBalance: formatBaseUnitsToDecimal(source.xlmBalanceBaseUnits, true),
        xlmAvailableForFee: formatBaseUnitsToDecimal(source.xlmAvailableForFeeBaseUnits, true),
        hasUsdcTrustline: source.usdcTrustline.exists,
        usdcAuthorized: source.usdcTrustline.isAuthorized,
        usdcBalance: formatBaseUnitsToDecimal(source.usdcTrustline.balanceBaseUnits, true),
        usdcAvailableToSend: formatBaseUnitsToDecimal(
          source.usdcTrustline.availableToSendBaseUnits,
          true,
        ),
      },
      destination: destination
        ? {
            publicKey: destination.publicKey,
            exists: destination.exists,
            hasUsdcTrustline: destination.usdcTrustline.exists,
            usdcAuthorized: destination.usdcTrustline.isAuthorized,
            usdcBalance: formatBaseUnitsToDecimal(destination.usdcTrustline.balanceBaseUnits, true),
          }
        : null,
    },
    200,
  );
}
