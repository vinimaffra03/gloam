import { InvalidHolderRefError } from '../errors/index.js';

/** Human-readable demo label. It is never an on-chain identity or product key. */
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
