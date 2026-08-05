import { describe, expect, it } from 'vitest';
import { resolveProductProofMode } from './proofMode';

describe('product proof mode', () => {
  it('defaults to disabled and never permits localnet in production', () => {
    expect(resolveProductProofMode(undefined, 'production')).toBe('disabled');
    expect(resolveProductProofMode('localnet', 'production')).toBe('disabled');
  });

  it('requires explicit localnet or wallet configuration', () => {
    expect(resolveProductProofMode('localnet', 'development')).toBe('localnet');
    expect(resolveProductProofMode('wallet', 'production')).toBe('wallet');
    expect(resolveProductProofMode('invalid', 'development')).toBe('disabled');
  });
});
