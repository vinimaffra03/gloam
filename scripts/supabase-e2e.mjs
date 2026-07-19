import { cleanSensitiveE2eArtifacts } from './e2e-artifacts.mjs';
import {
  buildSharedWorkspacePackages,
  readSupabaseEnv,
  root,
  runPnpm,
  runSupabase,
} from './supabase-env.mjs';

let startedHere = false;

try {
  buildSharedWorkspacePackages();
  const initialStatus = runSupabase(['status', '-o', 'json'], {
    capture: true,
    allowFailure: true,
  });
  startedHere = initialStatus.status !== 0;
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
    GLOAM_E2E_SENSITIVE: '1',
    GLOAM_API_URL: 'http://127.0.0.1:3001',
    SUPABASE_URL: local.apiUrl,
    SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
    NEXT_PUBLIC_SUPABASE_URL: local.apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
  });
} finally {
  cleanSensitiveE2eArtifacts(root);
  if (startedHere && process.env.GLOAM_KEEP_SUPABASE !== '1') {
    runSupabase(['stop'], { allowFailure: true });
  }
}
