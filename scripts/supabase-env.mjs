import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { minimalChildEnv, positiveTimeout } from './process-env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'supabase', 'dist', 'supabase.js');

export function supabaseCommandTimeoutMs(args, sourceEnv = process.env) {
  if (args[0] === 'status') {
    return Math.min(
      positiveTimeout(sourceEnv.GLOAM_SUPABASE_STATUS_TIMEOUT_MS, 30_000),
      30_000,
    );
  }
  const configured = positiveTimeout(sourceEnv.GLOAM_SUPABASE_COMMAND_TIMEOUT_MS, 0);
  if (configured > 0) return configured;
  if (args[0] === 'stop') return 60_000;
  if (args[0] === 'start' || (args[0] === 'db' && args[1] === 'reset')) return 300_000;
  return 300_000;
}

function dockerHelp(message) {
  return `${message}. Check that the Docker daemon is running and responsive.`;
}

export function runSupabase(args, options = {}) {
  const sourceEnv = options.sourceEnv ?? process.env;
  const timeoutMs = options.timeoutMs ?? supabaseCommandTimeoutMs(args, sourceEnv);
  const spawn = options.spawnSyncImpl ?? spawnSync;
  const result = spawn(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: minimalChildEnv(options.env, sourceEnv),
    stdio: options.capture ? 'pipe' : 'inherit',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });

  const label = `supabase ${args.join(' ')}`;
  if (result.error?.code === 'ETIMEDOUT') {
    throw new Error(
      dockerHelp(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`),
    );
  }
  if (result.error) throw new Error(dockerHelp(`${label} could not start: ${result.error.message}`));

  if (!options.allowFailure && result.status !== 0) {
    const detail = options.capture ? `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() : '';
    throw new Error(dockerHelp(`${label} failed${detail ? `: ${detail}` : ''}`));
  }

  return result;
}

export function readSupabaseEnv() {
  const result = runSupabase(['status', '-o', 'env'], { capture: true });
  const values = {};

  for (const line of result.stdout.split(/\r?\n/)) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(?:"([\s\S]*)"|([^\s]*))$/);
    if (!match) continue;
    values[match[1]] = match[2] ?? match[3] ?? '';
  }

  return {
    apiUrl: values.API_URL ?? values.SUPABASE_URL,
    databaseUrl: values.DB_URL ?? values.DATABASE_URL,
    publishableKey: values.PUBLISHABLE_KEY ?? values.ANON_KEY,
    secretKey: values.SECRET_KEY ?? values.SERVICE_ROLE_KEY,
  };
}

export function runPnpm(args, extraEnv = {}, options = {}) {
  const sourceEnv = options.sourceEnv ?? process.env;
  const pnpmEntry = options.pnpmEntry ?? sourceEnv.npm_execpath;
  if (!pnpmEntry) throw new Error('Run this script through pnpm so npm_execpath is available.');

  const timeoutMs = options.timeoutMs ?? positiveTimeout(sourceEnv.GLOAM_PNPM_COMMAND_TIMEOUT_MS, 600_000);
  const spawn = options.spawnSyncImpl ?? spawnSync;
  const result = spawn(process.execPath, [pnpmEntry, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: minimalChildEnv(extraEnv, sourceEnv),
    stdio: 'inherit',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });
  const label = `pnpm ${args.join(' ')}`;
  if (result.error?.code === 'ETIMEDOUT') {
    throw new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`);
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label} failed`);
  return result;
}

export function buildSharedWorkspacePackages(run = runPnpm) {
  return run([
    '--filter',
    '@gloam/domain',
    '--filter',
    '@gloam/contract',
    'build',
  ]);
}

export { root };
