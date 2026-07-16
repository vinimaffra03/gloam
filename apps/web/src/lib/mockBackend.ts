import {
  BelowThresholdError,
  ClaimKey,
  NoAttestationError,
  ProofReplayError,
  Threshold,
} from '@gloam/domain';
import type {
  AttestResult,
  CredentialBackend,
  DemoPublicIncomeClaim,
  ProveResult,
} from './backend';
import {
  DEMO_CREDENTIAL_TYPE_CODE,
  DEMO_PROVIDER_ID,
  createDemoValidUntil,
  credentialTypeFromLedger,
  majorToMinorUnits,
  minorToMajorUnits,
  normalizeClaimKey,
  randomRequestScope,
} from './demoContract';

interface PrivateAttestation {
  holderRef: string;
  incomeMinor: bigint;
  requestScope: Uint8Array;
  claimKey: string;
  credentialType: bigint;
  validUntil: bigint;
  providerId: bigint;
}

interface PublicClaimRecord {
  thresholdMinor: bigint;
  credentialType: bigint;
  validUntil: bigint;
  providerId: bigint;
}

function holderLabelKey(holderRef: string): string {
  return holderRef.trim().toLowerCase();
}

export class MockCredentialBackend implements CredentialBackend {
  readonly demoOnly = true as const;
  readonly modeLabel = 'demo · mock';

  readonly #attestations = new Map<string, PrivateAttestation>();
  readonly #provenClaims = new Map<string, PublicClaimRecord>();
  readonly #usedClaimKeys = new Set<string>();
  #latencyMs = 400;

  async attest(holderRef: string, incomeMajor: bigint): Promise<AttestResult> {
    await this.#delay();
    return this.#storeAttestation(holderRef, incomeMajor);
  }

  async proveAtLeast(holderRef: string, thresholdMajor: bigint): Promise<ProveResult> {
    await this.#delay();
    const threshold = Threshold.of(thresholdMajor);
    const thresholdMinor = majorToMinorUnits(threshold.value);
    const attestation = this.#attestations.get(holderLabelKey(holderRef));
    if (!attestation) throw new NoAttestationError();
    if (attestation.incomeMinor < thresholdMinor) throw new BelowThresholdError();
    if (this.#usedClaimKeys.has(attestation.claimKey)) throw new ProofReplayError();

    this.#usedClaimKeys.add(attestation.claimKey);
    this.#provenClaims.set(attestation.claimKey, {
      thresholdMinor,
      credentialType: attestation.credentialType,
      validUntil: attestation.validUntil,
      providerId: attestation.providerId,
    });
    return { claimKey: attestation.claimKey };
  }

  async getProvenClaim(claimKey: string): Promise<DemoPublicIncomeClaim | null> {
    await this.#delay();
    const normalized = normalizeClaimKey(claimKey);
    const claim = this.#provenClaims.get(normalized);
    if (!claim) return null;
    return {
      claimKey: normalized,
      thresholdMajor: minorToMajorUnits(claim.thresholdMinor),
      credentialType: credentialTypeFromLedger(claim.credentialType),
      validUntil: claim.validUntil,
      providerId: Number(claim.providerId),
    };
  }

  listAttestedHolders(): string[] {
    return [...this.#attestations.values()]
      .map((attestation) => attestation.holderRef)
      .sort((left, right) => left.localeCompare(right));
  }

  listProvenClaimKeys(): string[] {
    return [...this.#provenClaims.keys()].sort((left, right) => left.localeCompare(right));
  }

  seedDemoData(): void {
    this.#storeAttestation('Ana Souza', 8500n);
  }

  setLatency(ms: number): void {
    this.#latencyMs = Math.max(0, ms);
  }

  #storeAttestation(holderRef: string, incomeMajor: bigint): AttestResult {
    const ref = holderRef.trim();
    if (!ref) throw new Error('Holder is required.');
    const incomeMinor = majorToMinorUnits(incomeMajor);
    if (incomeMinor <= 0n) throw new Error('Income must be greater than zero.');

    const labelKey = holderLabelKey(ref);
    const requestScope = randomRequestScope();
    // Mock mode mirrors request isolation without loading Compact/WASM. Real
    // localnet and Lace adapters derive this key with the compiled circuit.
    const claimKey = ClaimKey.fromBytes(randomRequestScope()).toHex();
    this.#attestations.set(labelKey, {
      holderRef: ref,
      incomeMinor,
      requestScope,
      claimKey,
      credentialType: DEMO_CREDENTIAL_TYPE_CODE,
      validUntil: createDemoValidUntil(),
      providerId: BigInt(DEMO_PROVIDER_ID),
    });
    return { claimKey };
  }

  #delay(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, this.#latencyMs));
  }
}
