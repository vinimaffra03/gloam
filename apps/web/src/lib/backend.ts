// The single seam between the Gloam UI and whatever stores/proves credentials.
// Screens depend ONLY on this interface (via React context), so the mock can be
// swapped for a real Midnight-backed implementation without touching a screen.
//
// Modelled 1:1 on the contract's observable behaviour (packages/contract):
//  - the attribute value is attested privately and is NEVER returned by any getter;
//  - a proof of "value ≥ threshold" reveals ONLY the threshold;
//  - the public record keeps the HIGHEST threshold ever proven per holder.
//
// Domain errors (BelowThresholdError, NoAttestationError, ProofReplayError,
// InvalidThresholdError) come from @gloam/domain — the single source of truth.

export interface CredentialBackend {
  /** Issuer attests a holder's private attribute value. Never returned by any getter. */
  attest(holderRef: string, pin: number, value: bigint): Promise<void>;

  /**
   * Holder proves their attested value is at least `threshold`.
   * On success the public record becomes `max(prior, threshold)`.
   * Rejects (revealing nothing about the value) when `threshold > value`,
   * when no attestation exists, or on replay of the same (holder, threshold).
   */
  proveAtLeast(holderRef: string, pin: number, threshold: bigint): Promise<void>;

  /** Verifier-facing read: the highest proven threshold, or null. Never the value. */
  getProvenThreshold(holderRef: string): Promise<bigint | null>;
}
