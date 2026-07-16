import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'supabase', 'dist', 'supabase.js');

export function runSupabase(args, options = {}) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
    stdio: options.capture ? 'pipe' : 'inherit',
  });

  if (!options.allowFailure && result.status !== 0) {
    const detail = options.capture ? `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() : '';
    throw new Error(`supabase ${args.join(' ')} failed${detail ? `: ${detail}` : ''}`);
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

export function runPnpm(args, extraEnv = {}) {
  const pnpmEntry = process.env.npm_execpath;
  if (!pnpmEntry) throw new Error('Run this script through pnpm so npm_execpath is available.');

  const result = spawnSync(process.execPath, [pnpmEntry, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error(`pnpm ${args.join(' ')} failed`);
}

export { root };
