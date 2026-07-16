import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const root = dirname(fileURLToPath(import.meta.url));
const webUrl = process.env.GLOAM_E2E_WEB_URL ?? 'http://127.0.0.1:3113';
const apiUrl = process.env.GLOAM_E2E_API_URL ?? 'http://127.0.0.1:3001';
const supabaseUrl = process.env.GLOAM_E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const operatorStorageState = join(root, 'e2e', '.auth', 'operator.json');
const managedServers = process.env.GLOAM_E2E_MANAGED_SERVERS === '1';
const mvpLocalnet = process.env.GLOAM_E2E_MVP_LOCALNET === '1';
const sensitiveRun = process.env.GLOAM_E2E_SENSITIVE === '1';
const privateLinkArtifactsOff = {
  trace: 'off' as const,
  screenshot: 'off' as const,
  video: 'off' as const,
};

function readLocalSupabaseEnv(): Record<string, string> {
  if (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return {};

  try {
    const cli = join(root, 'node_modules', 'supabase', 'dist', 'supabase.js');
    const output = execFileSync(process.execPath, [cli, 'status', '-o', 'env'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const values = Object.fromEntries(
      output
        .split(/\r?\n/)
        .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=(?:"([\s\S]*)"|([^\s]*))$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => [match[1], match[2] ?? match[3] ?? '']),
    );
    const publishableKey = values.PUBLISHABLE_KEY ?? values.ANON_KEY;
    const databaseUrl = values.DB_URL ?? values.DATABASE_URL;

    return {
      ...(publishableKey
        ? {
            SUPABASE_PUBLISHABLE_KEY: publishableKey,
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
          }
        : {}),
      ...(databaseUrl ? { GLOAM_DATABASE_URL: databaseUrl } : {}),
    };
  } catch {
    // Static discovery must remain usable while the local Supabase stack is down.
    return {};
  }
}

const serverEnv = {
  ...process.env,
  ...readLocalSupabaseEnv(),
  API_PORT: '3001',
  GLOAM_WEB_ORIGIN: webUrl,
  GLOAM_HOLDER_BASE_URL: webUrl,
  GLOAM_API_URL: apiUrl,
  SUPABASE_URL: supabaseUrl,
  NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
};

const projects = [
  {
    name: 'bootstrap',
    testMatch: /auth-bootstrap\.spec\.ts/,
    use: { ...devices['Desktop Chrome'] },
  },
  {
    name: 'desktop-chromium',
    testMatch: /verifier-flow\.spec\.ts/,
    dependencies: ['bootstrap'],
    use: {
      ...devices['Desktop Chrome'],
      storageState: operatorStorageState,
      ...privateLinkArtifactsOff,
    },
  },
  {
    name: 'mobile-chromium',
    testMatch: /verifier-flow\.spec\.ts/,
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
            trace: 'off' as const,
            screenshot: 'off' as const,
            video: 'off' as const,
          },
        },
      ]
    : []),
];

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.artifacts/test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: sensitiveRun
    ? [['line']]
    : [
        ['line'],
        ['html', { outputFolder: './e2e/.artifacts/report', open: 'never' }],
      ],
  use: {
    baseURL: webUrl,
    locale: 'en-US',
    timezoneId: 'America/Sao_Paulo',
    colorScheme: 'dark',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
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
          env: serverEnv,
          url: `${apiUrl}/health`,
          reuseExistingServer: true,
          timeout: 120_000,
        },
        {
          command:
            process.env.GLOAM_E2E_WEB_COMMAND ??
            'corepack pnpm@9.12.3 --filter @gloam/web dev --hostname 127.0.0.1 --port 3113',
          cwd: root,
          env: serverEnv,
          url: `${webUrl}/login`,
          reuseExistingServer: true,
          timeout: 120_000,
        },
      ],
});
