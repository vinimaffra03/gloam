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
      const productionUrls = nodeEnvironment === 'production' ? {
        GLOAM_WEB_ORIGIN: 'https://app.gloam.example',
        GLOAM_HOLDER_BASE_URL: 'https://app.gloam.example',
        SUPABASE_URL: 'https://project.supabase.co',
      } : {};
      expect(() =>
        assertSupportedRuntimeEnvironment({ NODE_ENV: nodeEnvironment, ...productionUrls }),
      ).not.toThrow();
    },
  );

  it('requires explicit HTTPS service URLs in production', () => {
    expect(() => assertSupportedRuntimeEnvironment({
      NODE_ENV: 'production',
      GLOAM_WEB_ORIGIN: 'https://app.gloam.example',
      GLOAM_HOLDER_BASE_URL: 'https://app.gloam.example',
      SUPABASE_URL: 'https://project.supabase.co',
    })).not.toThrow();

    for (const environment of [
      { NODE_ENV: 'production' },
      {
        NODE_ENV: 'production',
        GLOAM_WEB_ORIGIN: 'http://127.0.0.1:3113',
        GLOAM_HOLDER_BASE_URL: 'https://app.gloam.example',
        SUPABASE_URL: 'https://project.supabase.co',
      },
    ]) {
      expect(() => assertSupportedRuntimeEnvironment(environment)).toThrow();
    }
  });

  it('allows HTTP only on loopback during development and test', () => {
    expect(() => assertSupportedRuntimeEnvironment({
      NODE_ENV: 'development',
      GLOAM_WEB_ORIGIN: 'http://127.0.0.1:3113',
      GLOAM_HOLDER_BASE_URL: 'http://localhost:3113',
      SUPABASE_URL: 'http://127.0.0.1:44321',
    })).not.toThrow();
    expect(() => assertSupportedRuntimeEnvironment({
      NODE_ENV: 'development',
      GLOAM_WEB_ORIGIN: 'http://lan-host:3113',
    })).toThrow();
  });
});
