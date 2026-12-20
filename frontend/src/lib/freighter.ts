import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';

export const EXPECTED_TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

export interface FreighterWalletState {
  installed: boolean;
  connected: boolean;
  address: string | null;
  network: string | null;
  networkPassphrase: string | null;
  isTestnet: boolean;
  error: string | null;
}

export async function detectFreighterWallet(): Promise<FreighterWalletState> {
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
    const address = addrRes.address && addrRes.address.length > 0 ? addrRes.address : null;
    const networkPassphrase = netRes.networkPassphrase || null;

    return {
      installed: true,
      connected: Boolean(address),
      address,
      network: netRes.network || null,
      networkPassphrase,
      isTestnet: networkPassphrase === EXPECTED_TESTNET_PASSPHRASE,
      error: addrRes.error || netRes.error || null,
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

export async function connectFreighterWallet(): Promise<FreighterWalletState> {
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

  const netRes = await getNetworkDetails();
  const networkPassphrase = netRes.networkPassphrase || null;
  const isTestnet = networkPassphrase === EXPECTED_TESTNET_PASSPHRASE;

  return {
    installed: true,
    connected: true,
    address: access.address,
    network: netRes.network || null,
    networkPassphrase,
    isTestnet,
    error: isTestnet
      ? null
      : `Wrong network detected (${netRes.network || 'unknown'}). Switch Freighter to Stellar Testnet.`,
  };
}

export interface SignPreparedXdrParams {
  unsignedXdr: string;
  networkPassphrase: string;
  expectedSourceWallet: string;
}

export async function signPreparedXdrWithFreighter(
  params: SignPreparedXdrParams,
): Promise<{ signedXdr: string; signerAddress: string }> {
  const { unsignedXdr, networkPassphrase, expectedSourceWallet } = params;

  if (networkPassphrase !== EXPECTED_TESTNET_PASSPHRASE) {
    throw new Error('Refusing to sign non-Testnet transaction passphrase.');
  }

  const conn = await isConnected();
  if (!conn.isConnected) {
    throw new Error('Freighter wallet extension not detected. Install Freighter to sign locally.');
  }

  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error(access.error || 'Freighter access was denied.');
  }

  const netRes = await getNetworkDetails();
  if (netRes.networkPassphrase !== EXPECTED_TESTNET_PASSPHRASE) {
    throw new Error(
      `Freighter is connected to "${netRes.network || 'unknown'}". Switch to Stellar Testnet before signing.`,
    );
  }

  if (access.address !== expectedSourceWallet) {
    throw new Error(
      `Active Freighter wallet (${access.address.slice(0, 6)}…${access.address.slice(-4)}) does not match prepared source wallet (${expectedSourceWallet.slice(0, 6)}…${expectedSourceWallet.slice(-4)}).`,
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
    signerAddress: signed.signerAddress || access.address,
  };
}
