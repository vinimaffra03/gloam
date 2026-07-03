import { InvalidThresholdError } from '../errors/index.js';

/**
 * A strictly positive bound that a private attribute is proven to meet or exceed.
 * Mirrors the contract's `assert(threshold > 0)`.
 */
export class Threshold {
  private constructor(readonly value: bigint) {}

  static of(value: bigint): Threshold {
    if (value <= 0n) throw new InvalidThresholdError(value);
    return new Threshold(value);
  }

  /** Whether an attribute value clears this threshold — the only fact disclosed. */
  isSatisfiedBy(attribute: bigint): boolean {
    return attribute >= this.value;
  }

  equals(other: Threshold): boolean {
    return this.value === other.value;
  }

  max(other: Threshold): Threshold {
    return this.value >= other.value ? this : other;
  }

  toString(): string {
    return this.value.toString();
  }
}
