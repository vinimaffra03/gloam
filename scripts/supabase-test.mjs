import {
  buildSharedWorkspacePackages,
  readSupabaseEnv,
  runPnpm,
  runSupabase,
} from './supabase-env.mjs';

const initialStatus = runSupabase(['status', '-o', 'json'], { capture: true, allowFailure: true });
const startedHere = initialStatus.status !== 0;

try {
  buildSharedWorkspacePackages();
  if (startedHere) runSupabase(['start']);
  runSupabase(['db', 'reset', '--local']);
  runPnpm(['supabase:seed-pilot']);

  const local = readSupabaseEnv();
  runPnpm(['--filter', '@gloam/api', 'test'], {
    GLOAM_DATABASE_URL: local.databaseUrl,
    SUPABASE_URL: local.apiUrl,
    SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
    GLOAM_HOLDER_BASE_URL: 'http://127.0.0.1:3113',
  });
} finally {
  if (startedHere && process.env.GLOAM_KEEP_SUPABASE !== '1') {
    runSupabase(['stop'], { allowFailure: true });
  }
}
