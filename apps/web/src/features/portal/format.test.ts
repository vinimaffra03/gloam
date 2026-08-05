import { describe, expect, it } from 'vitest';
import { formatProtocolDate } from './format';

describe('protocol date formatting', () => {
  it('never constructs a Date outside the ECMAScript TimeClip range', () => {
    expect(formatProtocolDate('8640000000001')).toBe('Unavailable');
    expect(() => formatProtocolDate('8640000000001')).not.toThrow();
  });
});
