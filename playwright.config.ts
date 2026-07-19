import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import {
  buildApiServerEnv,
  buildWebServerEnv,
  discoverLocalSupabaseEnv,
} from './scripts/e2e-server-env.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const webUrl = process.env.GLOAM_E2E_WEB_URL ?? 'http://127.0.0.1:3113';
const apiUrl = process.env.GLOAM_E2E_API_URL ?? 'http://127.0.0.1:3001';
const supabaseUrl = process.env.GLOAM_E2E_SUPABASE_URL ?? 'http://127.0.0.1:44321';
const operatorStorageState = join(root, 'e2e', '.auth', 'operator.json');
const managedServers = process.env.GLOAM_E2E_MANAGED_SERVERS === '1';
const mvpLocalnet = process.env.GLOAM_E2E_MVP_LOCALNET === '1';
const privateLinkArtifactsOff = {
  trace: 'off' as const,
  screenshot: 'off' as const,
  video: 'off' as const,
};

function readLocalSupabaseEnv() {
  try {
    return discoverLocalSupabaseEnv(process.env);
  } catch {
    // Static discovery must remain usable while the local Supabase stack is down.
    return {};
  }
}

const localSupabase = readLocalSupabaseEnv();
const effectiveSupabaseUrl = localSupabase.apiUrl ?? supabaseUrl;
const publishableKey =
  localSupabase.publishableKey ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const apiServerEnv = buildApiServerEnv({
  nodeEnv: 'development',
  apiPort: new URL(apiUrl).port || '3001',
  databaseUrl: localSupabase.databaseUrl,
  webUrl,
  supabaseUrl: effectiveSupabaseUrl,
  supabasePublishableKey: publishableKey,
});
const webServerEnv = buildWebServerEnv({
  nodeEnv: 'development',
  apiUrl,
  webUrl,
  supabaseUrl: effectiveSupabaseUrl,
  supabasePublishableKey: publishableKey,
  productProofMode: mvpLocalnet ? 'localnet' : 'wallet',
});

const projects = [
  {
    name: 'bootstrap',
    testMatch: /(?:auth-bootstrap|privacy-harness)\.spec\.ts/,
    use: {
      ...devices['Desktop Chrome'],
      ...privateLinkArtifactsOff,
    },
  },
  {
    name: 'desktop-chromium',
    testMatch: /(?:verifier-flow|adverse-paths)\.spec\.ts/,
    dependencies: ['bootstrap'],
    use: {
      ...devices['Desktop Chrome'],
      storageState: operatorStorageState,
      ...privateLinkArtifactsOff,
    },
  },
  {
    name: 'mobile-chromium',
    testMatch: /(?:verifier-flow|adverse-paths)\.spec\.ts/,
    dependencies: ['desktop-chromium'],
    use: {
      ...devices['Pixel 7'],
      storageState: operatorStorageState,
      ...privateLinkArtifactsOff,
    },
  },
  ...(mvpLocalnet
    ? [
        {
          name: 'mvp-localnet',
          testMatch: /mvp-localnet-flow\.spec\.ts/,
          use: {
            ...devices['Desktop Chrome'],
            ...privateLinkArtifactsOff,
          },
        },
      ]
    : []),
];

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.artifacts/test-results',
  preserveOutput: 'never',
  globalTeardown: './e2e/global-teardown.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['./e2e/privacy-reporter.ts']],
  use: {
    baseURL: webUrl,
    locale: 'en-US',
    timezoneId: 'America/Sao_Paulo',
    colorScheme: 'dark',
    ...privateLinkArtifactsOff,
  },
  projects,
  webServer: managedServers
    ? undefined
    : [
        {
          command:
            process.env.GLOAM_E2E_API_COMMAND ??
            'corepack pnpm@9.12.3 --filter @gloam/api dev',
          cwd: root,
          env: apiServerEnv,
          url: `${apiUrl}/health`,
          reuseExistingServer: true,
          timeout: 120_000,
        },
        {
          command:
            process.env.GLOAM_E2E_WEB_COMMAND ??
            'corepack pnpm@9.12.3 --filter @gloam/web dev --hostname 127.0.0.1 --port 3113',
          cwd: root,
          env: webServerEnv,
          url: `${webUrl}/login`,
          reuseExistingServer: true,
          timeout: 120_000,
        },
      ],
});
