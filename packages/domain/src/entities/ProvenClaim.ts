import type { CredentialType } from '../value-objects/CredentialType.js';

/**
 * The request-scoped public fact a verifier can read after a successful proof.
 * Raw income, holder secrets, signatures, and source documents are absent.
 */
export interface ProvenClaim {
  readonly claimKey: string;
  readonly credentialType: CredentialType;
  readonly thresholdMinor: bigint;
  readonly validUntil: bigint;
  readonly providerId: number;
}
