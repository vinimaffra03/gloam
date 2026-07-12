// Gloam browser chain module — Lace/DApp-connector mode.
//
// CLIENT-SIDE ONLY (loaded via dynamic import, never during SSR): connects to
// the Lace wallet, builds midnight-js providers, joins the deployed credential
// contract and submits the proveIncomeAtLeast circuit with the ZK proof
// generated through the proof server the WALLET provides. Ported from the
// version-matched reference: example-zkloan/zkloan-credit-scorer-ui (SDK 4.1.x).
//
// Privacy: the holder's witness data (income, issuer signature, secret) lives in
// the in-memory private state + localStorage on the holder's machine. It feeds
// the local proof generation and never reaches the issuer or any Gloam server.
import {
  type ContractAddress,
  transientHash,
  CompactTypeBytes,
} from '@midnight-ntwrk/midnight-js-protocol/compact-runtime';
import * as ledgerNs from '@midnight-ntwrk/midnight-js-protocol/ledger';
import type { InitialAPI, ConnectedAPI, Configuration } from '@midnight-ntwrk/dapp-connector-api';
import type {
  MidnightProvider,
  WalletProvider,
  ZKConfigProvider,
  PrivateStateProvider,
} from '@midnight-ntwrk/midnight-js-types';
import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import { findDeployedContract, submitCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/compact-js';
import { GloamCredential, witnesses, type GloamPrivateState } from '@gloam/contract';

type GloamContract = GloamCredential.Contract<GloamPrivateState>;
export type GloamCircuitKeys = 'proveIncomeAtLeast' | 'registerProvider' | 'removeProvider';

const PRIVATE_STATE_ID = 'gloamCredentialPrivateState';
const bytes32Type = new CompactTypeBytes(32);

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const cleaned = hex.trim().replace(/^0x/, '');
  const matches = cleaned.match(/.{1,2}/g) ?? [];
  return new Uint8Array(matches.map((byte) => parseInt(byte, 16)));
}

/** Derive the holder's public identity with the SAME pure circuits the circuit runs. */
export function deriveHolder(userSecret: Uint8Array, pin: bigint): {
  publicKey: Uint8Array;
  publicKeyHex: string;
  keyHash: bigint;
} {
  const publicKey = GloamCredential.pureCircuits.deriveUserPublicKey(userSecret, pin);
  return { publicKey, publicKeyHex: bytesToHex(publicKey), keyHash: transientHash(bytes32Type, publicKey) };
}

// In-memory private state provider implementing the full PrivateStateProvider
// interface (incl. setContractAddress). Copied from the zkloan-ui reference.
function inMemoryPrivateStateProvider<PSI extends string, PS>(): PrivateStateProvider<PSI, PS> {
  const states = new Map<string, PS>();
  const signingKeys = new Map<string, unknown>();
  let contractAddress: string | null = null;
  const scopedKey = (key: PSI): string => (contractAddress ? `${contractAddress}:${key}` : key);

  return {
    setContractAddress(address: ContractAddress): void {
      contractAddress = address;
    },
    async get(key: PSI): Promise<PS | null> {
      return states.get(scopedKey(key)) ?? null;
    },
    async set(key: PSI, value: PS): Promise<void> {
      states.set(scopedKey(key), value);
    },
    async remove(key: PSI): Promise<void> {
      states.delete(scopedKey(key));
    },
    async clear(): Promise<void> {
      states.clear();
    },
    async setSigningKey(address: ContractAddress, signingKey: unknown): Promise<void> {
      signingKeys.set(address, signingKey);
    },
    async getSigningKey(address: ContractAddress): Promise<unknown | null> {
      return signingKeys.get(address) ?? null;
    },
    async removeSigningKey(address: ContractAddress): Promise<void> {
      signingKeys.delete(address);
    },
    async clearSigningKeys(): Promise<void> {
      signingKeys.clear();
    },
    async exportPrivateStates(): Promise<never> {
      throw new Error('Export not supported in in-memory provider');
    },
    async importPrivateStates(): Promise<never> {
      throw new Error('Import not supported in in-memory provider');
    },
  } as any;
}

export interface LaceSession {
  wallet: ConnectedAPI;
  config: Configuration;
  shieldedAddress: string | null;
  providers: any;
  compiledContract: any;
  contractAddress: ContractAddress;
  privateStateProvider: PrivateStateProvider<string, GloamPrivateState>;
  onFlow?: (message: string | undefined) => void;
}

async function waitForConnector(timeoutMs = 5_000): Promise<InitialAPI> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const midnight = (window as unknown as { midnight?: Record<string, InitialAPI> }).midnight;
    const api = midnight?.mnLace ?? (midnight ? Object.values(midnight)[0] : undefined);
    if (api) return api;
    if (Date.now() > deadline) {
      throw new Error('Midnight Lace wallet was not found. Is the extension installed and unlocked?');
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}

/**
 * Connects Lace, builds providers and joins the deployed credential contract.
 * `networkId` e.g. 'preprod' | 'undeployed'; `contractAddress` from env.
 */
export async function openLaceSession(options: {
  networkId: string;
  contractAddress: string;
  initialPrivateState: GloamPrivateState;
  onFlow?: (message: string | undefined) => void;
}): Promise<LaceSession> {
  const { networkId, contractAddress, initialPrivateState, onFlow } = options;

  onFlow?.('Connecting to Lace wallet...');
  const initialAPI = await waitForConnector();
  const wallet = await initialAPI.connect(networkId);
  const status = await wallet.getConnectionStatus();
  if (status.status === 'connected') {
    setNetworkId(status.networkId);
  }
  const config = await wallet.getConfiguration();
  if (!config.proverServerUri) {
    throw new Error('Lace did not provide a proof server. Configure it in the wallet.');
  }
  const addresses = await wallet.getShieldedAddresses();
  if (!addresses.shieldedCoinPublicKey || !addresses.shieldedEncryptionPublicKey) {
    throw new Error('Lace did not provide the required public keys.');
  }

  const zkBase = `${window.location.origin}/zk/credential`;
  const zkConfigProvider: ZKConfigProvider<GloamCircuitKeys> = new FetchZkConfigProvider<GloamCircuitKeys>(
    zkBase,
    fetch.bind(window),
  );
  const proofProvider = httpClientProofProvider(config.proverServerUri, zkConfigProvider);
  const publicDataProvider = indexerPublicDataProvider(config.indexerUri, config.indexerWsUri);
  const privateStateProvider = inMemoryPrivateStateProvider<string, GloamPrivateState>();

  const walletProvider: WalletProvider = {
    getCoinPublicKey(): ledgerNs.CoinPublicKey {
      return addresses.shieldedCoinPublicKey as ledgerNs.CoinPublicKey;
    },
    getEncryptionPublicKey(): ledgerNs.EncPublicKey {
      return addresses.shieldedEncryptionPublicKey as ledgerNs.EncPublicKey;
    },
    async balanceTx(
      tx: ledgerNs.Transaction<ledgerNs.SignatureEnabled, ledgerNs.Proof, ledgerNs.PreBinding>,
    ): Promise<ledgerNs.FinalizedTransaction> {
      onFlow?.('Signing the transaction in Lace...');
      const serializedStr = bytesToHex(tx.serialize());
      // Lace expects (tx, options) — the extension appends {sender} as 3rd arg.
      const result = await (wallet as any).balanceUnsealedTransaction(serializedStr, {});
      const finalized = ledgerNs.Transaction.deserialize(
        'signature',
        'proof',
        'binding',
        hexToBytes(result.tx),
      ) as ledgerNs.FinalizedTransaction;
      onFlow?.(undefined);
      return finalized;
    },
  };

  const midnightProvider: MidnightProvider = {
    async submitTx(tx: ledgerNs.FinalizedTransaction): Promise<ledgerNs.TransactionId> {
      onFlow?.('Submitting the transaction...');
      await wallet.submitTransaction(bytesToHex(tx.serialize()));
      const txId = tx.identifiers()[0];
      onFlow?.(undefined);
      return txId as ledgerNs.TransactionId;
    },
  };

  const providers = {
    privateStateProvider,
    zkConfigProvider,
    proofProvider,
    publicDataProvider,
    walletProvider,
    midnightProvider,
  };

  onFlow?.('Connecting to the Gloam contract...');
  const compiledContract = CompiledContract.make<GloamContract>('credential', GloamCredential.Contract).pipe(
    CompiledContract.withWitnesses(witnesses),
    CompiledContract.withCompiledFileAssets(zkBase),
  );

  await findDeployedContract(providers as any, {
    contractAddress,
    compiledContract,
    privateStateId: PRIVATE_STATE_ID,
    initialPrivateState,
  });
  onFlow?.(undefined);

  return {
    wallet,
    config,
    shieldedAddress: addresses.shieldedAddress ?? null,
    providers,
    compiledContract,
    contractAddress,
    privateStateProvider,
    ...(onFlow ? { onFlow } : {}),
  };
}

/** Submit the real ZK proof: income >= threshold, revealing only the threshold. */
export async function proveIncomeAtLeast(
  session: LaceSession,
  privateState: GloamPrivateState,
  pin: bigint,
  threshold: bigint,
): Promise<{ txId: string; blockHeight: number }> {
  session.onFlow?.('Generating the ZK proof (this can take up to 1 min)...');
  await session.privateStateProvider.set(PRIVATE_STATE_ID, privateState);

  const finalized = await submitCallTx(session.providers, {
    compiledContract: session.compiledContract,
    contractAddress: session.contractAddress,
    circuitId: 'proveIncomeAtLeast' as GloamCircuitKeys,
    args: [pin, threshold] as [bigint, bigint],
    privateStateId: PRIVATE_STATE_ID,
  });
  session.onFlow?.(undefined);
  return { txId: String(finalized.public.txId), blockHeight: Number(finalized.public.blockHeight) };
}

/** Wallet-free public read: the proven threshold for a holder key, or null. */
export async function readProvenThreshold(options: {
  indexerUri: string;
  indexerWsUri: string;
  networkId: string;
  contractAddress: string;
  holderKeyHex: string;
}): Promise<bigint | null> {
  setNetworkId(options.networkId);
  const publicDataProvider = indexerPublicDataProvider(options.indexerUri, options.indexerWsUri);
  const contractState = await publicDataProvider.queryContractState(options.contractAddress);
  if (!contractState) return null;
  const state = GloamCredential.ledger(contractState.data);
  const key = hexToBytes(options.holderKeyHex);
  if (key.length !== 32 || !state.provenThreshold.member(key)) return null;
  return state.provenThreshold.lookup(key);
}
