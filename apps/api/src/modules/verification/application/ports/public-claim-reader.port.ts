export interface PublicClaimSnapshot {
  readonly claimKey: Uint8Array;
  readonly thresholdMinor: bigint;
  readonly credentialType: number;
  readonly validUntil: bigint;
  readonly providerId: number;
}

export interface PublicClaimObservedState {
  readonly network: string;
  readonly contractAddress: string;
  readonly observedAt: Date;
}

export interface PublicClaimReadResult {
  readonly claim: PublicClaimSnapshot | null;
  readonly providerRegistered: boolean;
  readonly observedState: PublicClaimObservedState;
}

export interface PublicClaimReader {
  readClaim(claimKey: Uint8Array, providerId: number): Promise<PublicClaimReadResult>;
}

export const PUBLIC_CLAIM_READER = Symbol('PublicClaimReader');
