import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bootstrapApi } from '../bootstrap.js';
import { assertSupportedRuntimeEnvironment } from '../shared/runtime/runtime-environment.js';

describe('API runtime environment boundary', () => {
  it('keeps the developer command explicit without weakening production bootstrap', () => {
    const developerBootstrap = readFileSync(
      join(__dirname, '..', '..', 'scripts', 'dev.mjs'),
      'utf8',
    );
    expect(developerBootstrap).toContain("process.env.NODE_ENV = 'development'");
    expect(developerBootstrap).toContain("import('../src/main.ts')");
  });

  it.each([undefined, '', 'staging', 'prod'])('rejects unknown NODE_ENV %s', (nodeEnvironment) => {
    expect(() => assertSupportedRuntimeEnvironment({ NODE_ENV: nodeEnvironment })).toThrow(
      'NODE_ENV must be explicitly set',
    );
  });

  it.each([undefined, 'staging'])(
    'fails the real bootstrap before Nest starts when NODE_ENV is %s',
    async (nodeEnvironment) => {
      await expect(bootstrapApi({ NODE_ENV: nodeEnvironment })).rejects.toThrow(
        'NODE_ENV must be explicitly set',
      );
    },
  );

  it.each(['development', 'test', 'production'])(
    'accepts the explicit %s runtime',
    (nodeEnvironment) => {
      expect(() =>
        assertSupportedRuntimeEnvironment({ NODE_ENV: nodeEnvironment }),
      ).not.toThrow();
    },
  );
});
