import type { CredentialType } from '@gloam/domain';

// DEMO-ONLY seam for the three /demo screens. This is not an MVP product API,
// wallet boundary, or persistence contract.

export interface AttestResult {
  /** Public key derived for this one verification request. */
  claimKey: string;
}

export interface ProveResult {
  /** Exact request claim the verifier must read. */
  claimKey: string;
}

export interface DemoPublicIncomeClaim {
  claimKey: string;
  /** Whole BRL for the demo UI; adapters convert from contract minor units. */
  thresholdMajor: bigint;
  credentialType: CredentialType;
  validUntil: bigint;
  providerId: number;
}

export interface CredentialBackend {
  readonly demoOnly: true;
  /** Human label for the existing /demo mode badge. */
  readonly modeLabel: string;

  setFlowListener?(listener: (message: string | undefined) => void): void;

  /** Create a fresh request-scoped private monthly-income attestation. */
  attest(holderRef: string, incomeMajor: bigint): Promise<AttestResult>;

  /** Prove the current request attestation once and return its public claim key. */
  proveAtLeast(holderRef: string, thresholdMajor: bigint): Promise<ProveResult>;

  /** Read one exact request claim. Raw income is never part of this result. */
  getProvenClaim(claimKey: string): Promise<DemoPublicIncomeClaim | null>;
}
