import { describe, expect, it } from 'vitest';
import {
  assertDevHolderRequestAllowed,
  createDevHolderProcessEnv,
} from './devHolderSecurity';

function request(origin = 'http://127.0.0.1:3113', url = 'http://127.0.0.1:3113/api/dev-holder/prove') {
  return new Request(url, { method: 'POST', headers: { origin } });
}

describe('legacy demo holder security boundary', () => {
  it('accepts only explicit development, opt-in, undeployed, same-origin loopback requests', () => {
    expect(() => assertDevHolderRequestAllowed(request(), {
      NODE_ENV: 'development',
      GLOAM_DEV_HOLDER_ENABLED: 'true',
    }, 'undeployed')).not.toThrow();

    for (const [environment, network, candidate] of [
      [{ NODE_ENV: 'production', GLOAM_DEV_HOLDER_ENABLED: 'true' }, 'undeployed', request()],
      [{ NODE_ENV: 'development' }, 'undeployed', request()],
      [{ NODE_ENV: 'development', GLOAM_DEV_HOLDER_ENABLED: 'true' }, 'preprod', request()],
      [{ NODE_ENV: 'development', GLOAM_DEV_HOLDER_ENABLED: 'true' }, 'undeployed', request('https://evil.example')],
      [{ NODE_ENV: 'development', GLOAM_DEV_HOLDER_ENABLED: 'true' }, 'undeployed', request('https://gloam.example', 'https://gloam.example/api/dev-holder/prove')],
    ] as const) {
      expect(() => assertDevHolderRequestAllowed(candidate, environment, network)).toThrow();
    }
  });

  it('passes only platform requirements and explicit witness values to the wallet child', () => {
    const child = createDevHolderProcessEnv({
      GLOAM_USER_SECRET_HEX: 'explicit-private-witness',
    }, {
      PATH: 'tools',
      SYSTEMROOT: 'C:\\Windows',
      NPM_TOKEN: 'must-not-leak',
      DATABASE_URL: 'must-not-leak',
      GLOAM_USER_SECRET_HEX: 'ambient-witness-must-not-leak',
    });

    expect(child).toEqual({
      PATH: 'tools',
      SYSTEMROOT: 'C:\\Windows',
      GLOAM_USER_SECRET_HEX: 'explicit-private-witness',
    });
  });
});
