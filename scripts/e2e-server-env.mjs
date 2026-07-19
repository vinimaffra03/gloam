import { minimalChildEnv } from './process-env.mjs';
import { readSupabaseEnv } from './supabase-env.mjs';

function present(value) {
  return value === undefined || value === null || value === '' ? undefined : String(value);
}

export function discoverLocalSupabaseEnv(sourceEnv = process.env, readImpl = readSupabaseEnv) {
  const direct = {
    apiUrl: present(sourceEnv.SUPABASE_URL ?? sourceEnv.NEXT_PUBLIC_SUPABASE_URL),
    databaseUrl: present(sourceEnv.GLOAM_DATABASE_URL),
    publishableKey: present(
      sourceEnv.SUPABASE_PUBLISHABLE_KEY ?? sourceEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
  };
  if (direct.apiUrl && direct.databaseUrl && direct.publishableKey) return direct;

  const local = readImpl();
  return {
    apiUrl: direct.apiUrl ?? present(local.apiUrl),
    databaseUrl: direct.databaseUrl ?? present(local.databaseUrl),
    publishableKey: direct.publishableKey ?? present(local.publishableKey),
  };
}

export function buildApiServerEnv(config, sourceEnv = process.env) {
  return minimalChildEnv(
    {
      NODE_ENV: config.nodeEnv ?? 'development',
      API_PORT: config.apiPort,
      GLOAM_DATABASE_URL: config.databaseUrl,
      GLOAM_WEB_ORIGIN: config.webUrl,
      GLOAM_HOLDER_BASE_URL: config.webUrl,
      GLOAM_REQUEST_TTL_SECONDS: config.requestTtlSeconds ?? '604800',
      GLOAM_DEV_ISSUER_ENABLED: config.devIssuerEnabled ?? 'false',
      GLOAM_SANDBOX_ISSUER_ENABLED: config.sandboxIssuerEnabled ?? 'false',
      GLOAM_CHAIN_READ_TIMEOUT_MS: config.chainReadTimeoutMs,
      SUPABASE_URL: config.supabaseUrl,
      SUPABASE_PUBLISHABLE_KEY: config.supabasePublishableKey,
      PROVIDER_KEY_FILE: config.providerKeyFile,
      MIDNIGHT_NETWORK: config.midnightNetwork,
      MIDNIGHT_CONTRACT_ADDRESS: config.midnightContractAddress,
      MIDNIGHT_INDEXER_URL: config.midnightIndexerUrl,
      MIDNIGHT_INDEXER_WS_URL: config.midnightIndexerWsUrl,
    },
    sourceEnv,
  );
}

export function buildWebServerEnv(config, sourceEnv = process.env) {
  return minimalChildEnv(
    {
      NODE_ENV: config.nodeEnv ?? 'development',
      GLOAM_WEB_ORIGIN: config.webUrl,
      GLOAM_API_URL: config.apiUrl,
      NEXT_PUBLIC_GLOAM_API_URL: config.apiUrl,
      NEXT_PUBLIC_ISSUER_API_URL: config.apiUrl,
      NEXT_PUBLIC_SUPABASE_URL: config.supabaseUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: config.supabasePublishableKey,
      NEXT_PUBLIC_GLOAM_PRODUCT_PROOF_MODE: config.productProofMode ?? 'wallet',
      NEXT_PUBLIC_GLOAM_MODE: config.demoMode ?? 'mock',
      GLOAM_LOCALNET_HOLDER_ENABLED: config.localnetHolderEnabled ?? 'false',
      GLOAM_PROOF_TIMEOUT_MS: config.proofTimeoutMs,
      MIDNIGHT_NETWORK: config.midnightNetwork,
      MIDNIGHT_WALLET: config.midnightWallet,
      MIDNIGHT_CONTRACT_ADDRESS: config.midnightContractAddress,
      MIDNIGHT_NODE_URL: config.midnightNodeUrl,
      MIDNIGHT_INDEXER_URL: config.midnightIndexerUrl,
      MIDNIGHT_INDEXER_WS_URL: config.midnightIndexerWsUrl,
      MIDNIGHT_PROOF_SERVER_URL: config.midnightProofServerUrl,
      NEXT_PUBLIC_MIDNIGHT_NETWORK: config.midnightNetwork,
      NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS: config.midnightContractAddress,
      NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL: config.midnightIndexerWsUrl,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    sourceEnv,
  );
}
