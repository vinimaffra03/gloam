import { describe, it, expect } from 'vitest';
import { Predicate, Threshold, InvalidThresholdError } from '../index.js';

describe('Predicate / Threshold', () => {
  it('AT_LEAST is satisfied when value >= threshold', () => {
    const p = Predicate.atLeast(Threshold.of(3000n));
    expect(p.isSatisfiedBy(5000n)).toBe(true);
    expect(p.isSatisfiedBy(3000n)).toBe(true);
    expect(p.isSatisfiedBy(2999n)).toBe(false);
  });

  it('rejects a non-positive threshold (mirrors the contract assert)', () => {
    expect(() => Threshold.of(0n)).toThrow(InvalidThresholdError);
    expect(() => Threshold.of(-1n)).toThrow(InvalidThresholdError);
  });

  it('max keeps the higher threshold (mirrors provenThreshold)', () => {
    expect(Threshold.of(4000n).max(Threshold.of(3000n)).value).toBe(4000n);
    expect(Threshold.of(3000n).max(Threshold.of(4000n)).value).toBe(4000n);
  });

  it('describe renders the predicate without the private value', () => {
    expect(Predicate.atLeast(Threshold.of(1000n)).describe()).toContain('1000');
  });
});
