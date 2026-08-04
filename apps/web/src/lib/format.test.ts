import { describe, expect, it } from 'vitest';
import { formatAmount, formatValidUntil } from './format';

describe('demo formatting', () => {
  it('formats large BRL bigint values without Number precision loss', () => {
    const formatted = formatAmount(9_007_199_254_740_993n);
    expect(formatted.replace(/\D/g, '')).toBe('9007199254740993');
  });

  it('does not crash when a public validity is outside the JavaScript Date range', () => {
    expect(() => formatValidUntil((1n << 64n) - 1n)).not.toThrow();
    expect(formatValidUntil((1n << 64n) - 1n)).toContain('Unix seconds');
  });
});
