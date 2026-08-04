import { describe, expect, it } from 'vitest';
import {
  DEMO_VALIDITY_SECONDS,
  createDemoValidUntil,
  majorToMinorUnits,
  minorToMajorUnits,
  randomRequestScope,
} from './demoContract';

describe('demo Contract V1.1 boundary helpers', () => {
  it('converts BRL integer inputs to centavos and exact reads back to BRL', () => {
    expect(majorToMinorUnits(6000n)).toBe(600000n);
    expect(minorToMajorUnits(850000n)).toBe(8500n);
    expect(() => minorToMajorUnits(600001n)).toThrow(/whole BRL/i);
  });

  it('uses an explicit short 15-minute demo validity', () => {
    expect(DEMO_VALIDITY_SECONDS).toBe(15n * 60n);
    expect(createDemoValidUntil(2_000_000_000_000)).toBe(2_000_000_900n);
  });

  it('creates a fresh 32-byte request scope', () => {
    const first = randomRequestScope();
    const second = randomRequestScope();

    expect(first).toHaveLength(32);
    expect(second).toHaveLength(32);
    expect(first).not.toEqual(second);
  });
});
