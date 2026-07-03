import { Threshold } from '../value-objects/Threshold.js';

export type PredicateKind = 'AT_LEAST';

/**
 * A statement proven about a private attribute, revealing only the predicate.
 * Today: `AT_LEAST` (value ≥ threshold), matching the contract circuit.
 */
export class Predicate {
  private constructor(
    readonly kind: PredicateKind,
    readonly threshold: Threshold,
  ) {}

  static atLeast(threshold: Threshold): Predicate {
    return new Predicate('AT_LEAST', threshold);
  }

  /** Evaluate against the private value. The value itself is never revealed. */
  isSatisfiedBy(attribute: bigint): boolean {
    switch (this.kind) {
      case 'AT_LEAST':
        return this.threshold.isSatisfiedBy(attribute);
    }
  }

  describe(): string {
    switch (this.kind) {
      case 'AT_LEAST':
        return `value ≥ ${this.threshold.toString()}`;
    }
  }
}
