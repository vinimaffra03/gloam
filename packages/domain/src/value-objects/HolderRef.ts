import { InvalidHolderRefError } from '../errors/index.js';

/**
 * A stable, verifier-facing reference to a holder. In the mock backend this is a
 * human id; on-chain the real key is `deriveUserPublicKey(secret, pin)` (the
 * holder proves knowledge of the secret — the ref never carries it).
 */
export class HolderRef {
  private constructor(readonly value: string) {}

  static of(value: string): HolderRef {
    const trimmed = value.trim();
    if (trimmed.length === 0) throw new InvalidHolderRefError();
    return new HolderRef(trimmed);
  }

  equals(other: HolderRef): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
