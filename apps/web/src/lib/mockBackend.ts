// In-memory mock backend. Faithfully replicates the OBSERVABLE semantics of the
// real contract (packages/contract/src/credential.compact), so the UI behaves
// identically once a real Midnight backend is dropped in.
import {
  AttributeValue,
  Threshold,
  BelowThresholdError,
  NoAttestationError,
  ProofReplayError,
} from '@gloam/domain';
import type { CredentialBackend, ProveResult } from './backend';

/** Private, issuer-attested record. Never exposed outside this module. */
interface PrivateAttestation {
  holderRef: string;
  value: bigint; // PRIVATE — the whole point is that this never escapes.
}

/** Composite identity key, mirroring deriveUserPublicKey(secret, pin). */
function identityKey(holderRef: string, pin: number): string {
  return `${holderRef.trim().toLowerCase()}#${pin}`;
}

export class MockCredentialBackend implements CredentialBackend {
  readonly modeLabel = 'demo · mock';

  // PRIVATE state — analogous to the prover's private state on Midnight.
  readonly #attestations = new Map<string, PrivateAttestation>();
  // PUBLIC ledger state — analogous to `provenThreshold` on-chain.
  readonly #provenThreshold = new Map<string, bigint>();
  // Anti-replay markers — analogous to `usedNullifiers`.
  readonly #usedNullifiers = new Set<string>();
  #latencyMs = 400;

  async attest(holderRef: string, pin: number, value: bigint): Promise<void> {
    await this.#delay();
    const ref = holderRef.trim();
    if (ref.length === 0) throw new Error('Identificador do titular é obrigatório.');
    AttributeValue.of(value); // validates non-negative
    if (value <= 0n) throw new Error('O valor deve ser maior que zero.');
    this.#attestations.set(identityKey(ref, pin), { holderRef: ref, value });
  }

  async proveAtLeast(holderRef: string, pin: number, threshold: bigint): Promise<ProveResult> {
    await this.#delay();
    const bound = Threshold.of(threshold); // throws InvalidThresholdError if <= 0

    const attestation = this.#attestations.get(identityKey(holderRef, pin));
    if (!attestation) throw new NoAttestationError();

    // The value is read ONLY to compare; it is never returned.
    if (!bound.isSatisfiedBy(attestation.value)) throw new BelowThresholdError();

    const nullifier = `${identityKey(holderRef, pin)}@${threshold}`;
    if (this.#usedNullifiers.has(nullifier)) throw new ProofReplayError();
    this.#usedNullifiers.add(nullifier);

    const prior = this.#provenThreshold.get(attestation.holderRef) ?? 0n;
    this.#provenThreshold.set(attestation.holderRef, threshold > prior ? threshold : prior);

    // In mock mode the lookup key is simply the holder ref.
    return { holderKey: attestation.holderRef };
  }

  async getProvenThreshold(holderRef: string): Promise<bigint | null> {
    await this.#delay();
    return this.#provenThreshold.get(holderRef.trim()) ?? null;
  }

  // --- Demo-only helpers (NOT part of CredentialBackend) --------------------
  // Expose IDENTITIES only — never the value.
  listAttestedHolders(): string[] {
    const ids = new Set<string>();
    for (const a of this.#attestations.values()) ids.add(a.holderRef);
    return [...ids].sort((x, y) => x.localeCompare(y));
  }

  listHoldersWithProofs(): string[] {
    return [...this.#provenThreshold.keys()].sort((x, y) => x.localeCompare(y));
  }

  seedDemoData(): void {
    this.#attestations.set(identityKey('Ana Souza', 4321), { holderRef: 'Ana Souza', value: 8500n });
  }

  setLatency(ms: number): void {
    this.#latencyMs = Math.max(0, ms);
  }

  #delay(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, this.#latencyMs));
  }
}
