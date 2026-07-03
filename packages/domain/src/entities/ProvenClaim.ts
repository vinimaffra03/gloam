import type { CredentialType } from '../value-objects/CredentialType.js';

/**
 * The public, verifier-facing record of what a holder has proven — the highest
 * threshold cleared for a credential type. NEVER contains the attribute value.
 * Mirrors the contract's `provenThreshold` ledger entry.
 */
export interface ProvenClaim {
  readonly holderRef: string;
  readonly credentialType: CredentialType;
  readonly threshold: bigint;
}
