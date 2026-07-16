import { readSupabaseEnv, runPnpm, runSupabase } from './supabase-env.mjs';

const initialStatus = runSupabase(['status', '-o', 'json'], { capture: true, allowFailure: true });
const startedHere = initialStatus.status !== 0;

try {
  if (startedHere) runSupabase(['start']);
  runSupabase(['db', 'reset', '--local']);
  runPnpm(['supabase:seed-pilot']);

  const local = readSupabaseEnv();
  runPnpm(['test:e2e'], {
    API_PORT: '3001',
    GLOAM_DATABASE_URL: local.databaseUrl,
    GLOAM_WEB_ORIGIN: 'http://127.0.0.1:3113',
    GLOAM_HOLDER_BASE_URL: 'http://127.0.0.1:3113',
    GLOAM_REQUEST_TTL_SECONDS: '604800',
    GLOAM_DEV_ISSUER_ENABLED: 'false',
    GLOAM_API_URL: 'http://127.0.0.1:3001',
    SUPABASE_URL: local.apiUrl,
    SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
    NEXT_PUBLIC_SUPABASE_URL: local.apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
  });
} finally {
  if (startedHere && process.env.GLOAM_KEEP_SUPABASE !== '1') {
    runSupabase(['stop'], { allowFailure: true });
  }
}
