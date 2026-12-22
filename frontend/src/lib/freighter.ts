import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';
import { isStellarPublicKey } from './format';

export const EXPECTED_TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

function isValidTestnetResponse(
  network: string | null | undefined,
  networkPassphrase: string | null | undefined,
  expectedPassphrase: string,
): boolean {
  const normalizedNet = (network ?? '').trim().toUpperCase();
  const networkMatches = normalizedNet.length === 0 || normalizedNet === 'TESTNET';
  return networkPassphrase === expectedPassphrase && networkMatches;
}

export interface FreighterWalletState {
  installed: boolean;
  connected: boolean;
  address: string | null;
  network: string | null;
  networkPassphrase: string | null;
  isTestnet: boolean;
  error: string | null;
}

export async function detectFreighterWallet(
  expectedPassphrase = EXPECTED_TESTNET_PASSPHRASE,
): Promise<FreighterWalletState> {
  try {
    const conn = await isConnected();
    if (!conn.isConnected) {
      return {
        installed: false,
        connected: false,
        address: null,
        network: null,
        networkPassphrase: null,
        isTestnet: false,
        error: null,
      };
    }

    const addrRes = await getAddress();
    const netRes = await getNetworkDetails();
    const rawAddress = addrRes.address && addrRes.address.length > 0 ? addrRes.address : null;
    const address = rawAddress && isStellarPublicKey(rawAddress) ? rawAddress : null;
    const networkPassphrase = netRes.networkPassphrase || null;

    return {
      installed: true,
      connected: Boolean(address),
      address,
      network: netRes.network || null,
      networkPassphrase,
      isTestnet: isValidTestnetResponse(netRes.network, networkPassphrase, expectedPassphrase),
      error:
        addrRes.error ||
        netRes.error ||
        (rawAddress && !address ? 'Freighter returned an invalid Stellar public key.' : null),
    };
  } catch (err) {
    return {
      installed: false,
      connected: false,
      address: null,
      network: null,
      networkPassphrase: null,
      isTestnet: false,
      error: err instanceof Error ? err.message : 'Unable to reach Freighter extension',
    };
  }
}

export async function connectFreighterWallet(
  expectedPassphrase = EXPECTED_TESTNET_PASSPHRASE,
): Promise<FreighterWalletState> {
  const conn = await isConnected();
  if (!conn.isConnected) {
    return {
      installed: false,
      connected: false,
      address: null,
      network: null,
      networkPassphrase: null,
      isTestnet: false,
      error: 'Freighter browser extension is not installed or unavailable.',
    };
  }

  const access = await requestAccess();
  if (access.error || !access.address) {
    return {
      installed: true,
      connected: false,
      address: null,
      network: null,
      networkPassphrase: null,
      isTestnet: false,
      error: access.error || 'Wallet connection was rejected in Freighter.',
    };
  }

  if (!isStellarPublicKey(access.address)) {
    return {
      installed: true,
      connected: false,
      address: null,
      network: null,
      networkPassphrase: null,
      isTestnet: false,
      error: 'Freighter returned an invalid Stellar public key format.',
    };
  }

  const netRes = await getNetworkDetails();
  const networkPassphrase = netRes.networkPassphrase || null;
  const isTestnet = isValidTestnetResponse(netRes.network, networkPassphrase, expectedPassphrase);

  return {
    installed: true,
    connected: true,
    address: access.address,
    network: netRes.network || null,
    networkPassphrase,
    isTestnet,
    error: netRes.error
      ? netRes.error
      : isTestnet
        ? null
        : `Wrong network detected (${netRes.network || 'unknown'}). Switch Freighter to Stellar Testnet.`,
  };
}

export interface SignPreparedXdrParams {
  unsignedXdr: string;
  networkPassphrase: string;
  expectedSourceWallet: string;
  expectedPassphrase?: string;
  skipReconnect?: boolean;
}

export async function signPreparedXdrWithFreighter(
  params: SignPreparedXdrParams,
): Promise<{ signedXdr: string; signerAddress: string }> {
  const {
    unsignedXdr,
    networkPassphrase,
    expectedSourceWallet,
    expectedPassphrase = EXPECTED_TESTNET_PASSPHRASE,
    skipReconnect = false,
  } = params;

  if (networkPassphrase !== expectedPassphrase) {
    throw new Error('Refusing to sign non-Testnet transaction passphrase.');
  }

  let activeAddress: string;
  if (skipReconnect) {
    const addrRes = await getAddress();
    if (addrRes.error || !addrRes.address) {
      throw new Error(addrRes.error || 'Unable to verify active Freighter account.');
    }
    activeAddress = addrRes.address;
  } else {
    const conn = await isConnected();
    if (!conn.isConnected) {
      throw new Error('Freighter wallet extension not detected. Install Freighter to sign locally.');
    }

    const access = await requestAccess();
    if (access.error || !access.address) {
      throw new Error(access.error || 'Freighter access was denied.');
    }
    activeAddress = access.address;
  }

  if (!isStellarPublicKey(activeAddress)) {
    throw new Error('Active Freighter account is not a valid Stellar public key.');
  }

  const netRes = await getNetworkDetails();
  if (
    netRes.error ||
    !isValidTestnetResponse(netRes.network, netRes.networkPassphrase, expectedPassphrase)
  ) {
    throw new Error(
      `Freighter is connected to "${netRes.network || 'unknown'}". Switch to Stellar Testnet before signing.`,
    );
  }

  if (activeAddress !== expectedSourceWallet) {
    throw new Error(
      `Active Freighter wallet (${activeAddress.slice(0, 6)}…${activeAddress.slice(-4)}) does not match prepared source wallet (${expectedSourceWallet.slice(0, 6)}…${expectedSourceWallet.slice(-4)}).`,
    );
  }

  const signed = await signTransaction(unsignedXdr, {
    networkPassphrase,
    address: expectedSourceWallet,
  });

  if (signed.error || !signed.signedTxXdr) {
    throw new Error(signed.error || 'Transaction signature was cancelled in Freighter.');
  }

  return {
    signedXdr: signed.signedTxXdr,
    signerAddress: signed.signerAddress || activeAddress,
  };
}
