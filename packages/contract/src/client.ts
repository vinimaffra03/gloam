// Gloam typed contract client.
//
// Read-side: queries the PUBLIC ledger through the Midnight indexer — no wallet
// needed, no private data involved. Works in Node today; the same code path is
// browser-compatible (fetch/ws based) and is the base for the Lace-mode backend.
//
// Identity: derives the holder's public key / key-hash with the SAME pure
// circuits the contract runs in-circuit, so bytes match exactly.
// SPDX-License-Identifier: Apache-2.0

import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import { CompactTypeBytes, transientHash } from '@midnight-ntwrk/compact-runtime';
import { ledger, pureCircuits, type Ledger } from './managed/credential/contract/index.js';

const bytes32Type = new CompactTypeBytes(32);

// midnight-js 4.x network ids are plain strings (e.g. 'undeployed', 'testnet').
export type GloamNetwork = 'undeployed' | 'testnet' | 'preprod';

export interface GloamClientConfig {
  /** Indexer HTTP GraphQL endpoint, e.g. http://localhost:8088/api/v4/graphql */
  indexerUri: string;
  /** Indexer WS GraphQL endpoint, e.g. ws://localhost:8088/api/v4/graphql/ws */
  indexerWsUri: string;
  network: GloamNetwork;
}

export interface HolderIdentity {
  publicKey: Uint8Array;
  publicKeyHex: string;
  /** transientHash of the public key — what the issuer signs over. */
  keyHash: bigint;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes32(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error('Expected a 32-byte value encoded as 64 hex characters');
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Derive the holder's on-chain identity from their secret + PIN (all local). */
export function deriveHolderIdentity(userSecret: Uint8Array, pin: bigint): HolderIdentity {
  const publicKey = pureCircuits.deriveUserPublicKey(userSecret, pin);
  return {
    publicKey,
    publicKeyHex: bytesToHex(publicKey),
    keyHash: transientHash(bytes32Type, publicKey),
  };
}

/** Public-ledger read client (indexer-backed; wallet-free; privacy-neutral). */
export class GloamReadClient {
  private readonly provider: ReturnType<typeof indexerPublicDataProvider>;

  constructor(config: GloamClientConfig) {
    setNetworkId(config.network);
    this.provider = indexerPublicDataProvider(config.indexerUri, config.indexerWsUri);
  }

  /** Decoded public ledger of the credential contract, or null if not found. */
  async readLedger(contractAddress: string): Promise<Ledger | null> {
    const state = await this.provider.queryContractState(contractAddress);
    return state == null ? null : ledger(state.data);
  }

  /**
   * The highest threshold this holder has publicly proven, or null.
   * Accepts the holder public key as bytes or hex. Never returns the attribute
   * value — the ledger simply does not contain it.
   */
  async readProvenThreshold(
    contractAddress: string,
    holderKey: Uint8Array | string,
  ): Promise<bigint | null> {
    const key = typeof holderKey === 'string' ? hexToBytes32(holderKey) : holderKey;
    const state = await this.readLedger(contractAddress);
    if (state == null) return null;
    if (!state.provenThreshold.member(key)) return null;
    return state.provenThreshold.lookup(key);
  }
}
