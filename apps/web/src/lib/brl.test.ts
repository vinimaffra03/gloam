import { describe, expect, it } from 'vitest';
import { formatBrlFromMinor, parseWholeBrlToMinor } from './brl';

describe('whole BRL conversion', () => {
  it.each([
    ['1', '100'],
    ['6000', '600000'],
    ['6.000', '600000'],
    ['6 000', '600000'],
    ['R$ 6.000', '600000'],
  ])('converts %s to %s cents', (input, expected) => {
    expect(parseWholeBrlToMinor(input)).toBe(expected);
  });

  it.each(['', '0', '-1', '1.50', '1,50', 'R$ nope', '184467440737095517'])('rejects invalid whole BRL input %s', (input) => {
    expect(() => parseWholeBrlToMinor(input)).toThrow();
  });

  it('formats decimal minor units without losing precision', () => {
    expect(formatBrlFromMinor('600000')).toBe('R$\u00a06.000,00');
  });
});
