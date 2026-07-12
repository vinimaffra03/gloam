import { describe, expect, it } from 'vitest';
import { friendlyErrorMessage } from './friendlyErrors';

describe('friendly UI errors', () => {
  it('prioritizes missing Lace contract config over generic localnet config', () => {
    expect(friendlyErrorMessage(new Error('NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS is not configured.'), 'fallback'))
      .toBe('Missing Midnight contract address. Set NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS.');
  });

  it('maps raw infrastructure failures to user-friendly copy', () => {
    expect(friendlyErrorMessage(new Error('proof submission failed; TLS error; docker API unavailable'), 'fallback'))
      .toBe('Network or indexer is not reachable. Check Docker/Midnight services and try again.');
  });
});
