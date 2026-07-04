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

/** Result of a successful proof: the public key verifiers use to look it up. */
export interface ProveResult {
  /** Holder's derived public key (hex). Share it with verifiers — it is public. */
  holderKey: string;
}

export interface CredentialBackend {
  /** Human label for the mode badge (e.g. "demo · mock", "localnet · on-chain"). */
  readonly modeLabel: string;

  /**
   * Optional: register a listener for human-readable progress messages during
   * long operations (wallet signing, proof generation). Chain-backed modes
   * emit these; mock mode may omit the method entirely.
   */
  setFlowListener?(listener: (message: string | undefined) => void): void;

  /** Issuer attests a holder's private attribute value. Never returned by any getter. */
  attest(holderRef: string, pin: number, value: bigint): Promise<void>;

  /**
   * Holder proves their attested value is at least `threshold`.
   * On success the public record becomes `max(prior, threshold)` and the
   * holder's public lookup key is returned. Rejects (revealing nothing about
   * the value) when `threshold > value`, when no attestation exists, or on
   * replay of the same (holder, threshold).
   */
  proveAtLeast(holderRef: string, pin: number, threshold: bigint): Promise<ProveResult>;

  /**
   * Verifier-facing read: the highest proven threshold, or null. Never the value.
   * Mock mode accepts the holder name; on-chain modes take the holder key (hex).
   */
  getProvenThreshold(holderRefOrKey: string): Promise<bigint | null>;
}
