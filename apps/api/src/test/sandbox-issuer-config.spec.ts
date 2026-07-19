import { describe, expect, it } from 'vitest';
import { isSandboxIssuerEnabled } from '../modules/verification/verification.module.js';

describe('sandbox issuer configuration', () => {
  it('is disabled by default and for non-development runtimes', () => {
    expect(isSandboxIssuerEnabled({})).toBe(false);
    expect(
      isSandboxIssuerEnabled({
        NODE_ENV: 'production',
        GLOAM_SANDBOX_ISSUER_ENABLED: 'true',
      }),
    ).toBe(false);
    expect(
      isSandboxIssuerEnabled({
        NODE_ENV: 'staging',
        GLOAM_SANDBOX_ISSUER_ENABLED: 'true',
      }),
    ).toBe(false);
  });

  it('requires an explicit flag in development or a local test runtime', () => {
    for (const nodeEnv of ['development', 'test']) {
      expect(
        isSandboxIssuerEnabled({
          NODE_ENV: nodeEnv,
          GLOAM_SANDBOX_ISSUER_ENABLED: 'true',
        }),
      ).toBe(true);
      expect(
        isSandboxIssuerEnabled({
          NODE_ENV: nodeEnv,
          GLOAM_SANDBOX_ISSUER_ENABLED: 'false',
        }),
      ).toBe(false);
    }
  });
});
