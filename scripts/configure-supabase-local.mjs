import fs from 'node:fs';
import path from 'node:path';
import { readSupabaseEnv, root } from './supabase-env.mjs';

function upsertEnv(file, values) {
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const lines = existing.split(/\r?\n/).filter(Boolean);
  const names = new Set(Object.keys(values));
  const retained = lines.filter((line) => !names.has(line.split('=', 1)[0]));
  const additions = Object.entries(values).map(([name, value]) => `${name}=${value}`);
  fs.writeFileSync(file, `${[...retained, ...additions].join('\n')}\n`, 'utf8');
}

const local = readSupabaseEnv();
if (!local.apiUrl || !local.databaseUrl || !local.publishableKey || !local.secretKey) {
  throw new Error('Supabase local stack did not return all required connection values.');
}

upsertEnv(path.join(root, '.env.local'), {
  API_PORT: '3001',
  GLOAM_DATABASE_URL: local.databaseUrl,
  GLOAM_WEB_ORIGIN: 'http://127.0.0.1:3113',
  GLOAM_HOLDER_BASE_URL: 'http://127.0.0.1:3113',
  GLOAM_REQUEST_TTL_SECONDS: '604800',
  GLOAM_DEV_ISSUER_ENABLED: 'false',
  SUPABASE_URL: local.apiUrl,
  SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
  SUPABASE_SECRET_KEY: local.secretKey,
});

upsertEnv(path.join(root, 'apps', 'web', '.env.local'), {
  GLOAM_API_URL: 'http://127.0.0.1:3001',
  NEXT_PUBLIC_SUPABASE_URL: local.apiUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
});

console.log('Configured ignored local env files for Supabase, API, and web.');
