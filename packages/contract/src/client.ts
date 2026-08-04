// Typed, wallet-free read helpers for the Gloam public contract state.
// SPDX-License-Identifier: Apache-2.0

import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import { ledger, pureCircuits, type Ledger } from './managed/credential/contract/index.js';

export type GloamNetwork = 'undeployed' | 'testnet' | 'preprod';

export interface GloamClientConfig {
  indexerUri: string;
  indexerWsUri: string;
  network: GloamNetwork;
}

export interface ClaimIdentity {
  claimKey: Uint8Array;
  claimKeyHex: string;
  /** Field signed by the issuer; derived from the public request claim key. */
  holderCommitment: bigint;
}

export interface GloamPublicIncomeClaim {
  thresholdMinor: bigint;
  credentialType: bigint;
  validUntil: bigint;
  providerId: bigint;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes32(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error('Expected a 32-byte value encoded as 64 hex characters');
  }

  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** Derive one unlinkable public claim key from a holder secret and request scope. */
export function deriveClaimIdentity(
  userSecret: Uint8Array,
  requestScope: Uint8Array,
): ClaimIdentity {
  if (userSecret.length !== 32 || requestScope.length !== 32) {
    throw new Error('userSecret and requestScope must each be exactly 32 bytes');
  }

  const claimKey = pureCircuits.deriveClaimKey(userSecret, requestScope);
  return {
    claimKey,
    claimKeyHex: bytesToHex(claimKey),
    holderCommitment: pureCircuits.claimCommitment(claimKey),
  };
}

/** Public-ledger read client. It needs an indexer, never a wallet or private data. */
export class GloamReadClient {
  private readonly provider: ReturnType<typeof indexerPublicDataProvider>;

  constructor(config: GloamClientConfig) {
    setNetworkId(config.network);
    this.provider = indexerPublicDataProvider(config.indexerUri, config.indexerWsUri);
  }

  async readLedger(contractAddress: string): Promise<Ledger | null> {
    const state = await this.provider.queryContractState(contractAddress);
    return state == null ? null : ledger(state.data);
  }

  /** Read the exact public claim for one verification request, or null. */
  async readClaim(
    contractAddress: string,
    claimKey: Uint8Array | string,
  ): Promise<GloamPublicIncomeClaim | null> {
    const key = typeof claimKey === 'string' ? hexToBytes32(claimKey) : claimKey;
    if (key.length !== 32) {
      throw new Error('claimKey must be exactly 32 bytes');
    }

    const state = await this.readLedger(contractAddress);
    if (state == null || !state.provenClaims.member(key)) return null;
    return state.provenClaims.lookup(key);
  }
}
