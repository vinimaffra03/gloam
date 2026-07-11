#!/usr/bin/env node
// Boots the web app in LACE mode with env-driven contract/indexer values.
// This smoke focuses on browser bundle/read-path wiring. It does not claim
// public preprod is live unless the configured contract/indexer are verified.
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'apps', 'web');

function parseDotEnv(path) {
  if (!existsSync(path)) return {};
  const entries = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    entries[line.slice(0, idx)] = line.slice(idx + 1);
  }
  return entries;
}

const envFile = {
  ...parseDotEnv(join(root, '.env.local')),
  ...parseDotEnv(join(webDir, '.env.local')),
  ...process.env,
};

const contractAddress = envFile.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS ?? envFile.MIDNIGHT_CONTRACT_ADDRESS;
const network = envFile.NEXT_PUBLIC_MIDNIGHT_NETWORK ?? envFile.MIDNIGHT_NETWORK ?? 'undeployed';
const indexerWs = envFile.NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL ?? envFile.MIDNIGHT_INDEXER_WS_URL;
const issuerUrl = envFile.NEXT_PUBLIC_ISSUER_API_URL ?? `http://localhost:${envFile.API_PORT ?? '3001'}`;
const port = envFile.GLOAM_LACE_SMOKE_PORT ?? '3100';

if (!contractAddress) {
  console.error('Missing NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS or MIDNIGHT_CONTRACT_ADDRESS for Lace smoke.');
  process.exit(1);
}
if (!indexerWs) {
  console.error('Missing NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL or MIDNIGHT_INDEXER_WS_URL for Lace smoke.');
  process.exit(1);
}

// Keep ZK assets in sync (same as the predev hook).
spawnSync(process.execPath, [join(root, 'scripts', 'sync-zk-assets.mjs')], { stdio: 'inherit' });

// Invoke the Next binary directly via node - avoids .cmd spawn (EINVAL on Win).
const webRequire = createRequire(join(webDir, 'package.json'));
const nextBin = webRequire.resolve('next/dist/bin/next');

const child = spawn(process.execPath, [nextBin, 'dev', '-p', port], {
  cwd: webDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_GLOAM_MODE: 'lace',
    NEXT_PUBLIC_MIDNIGHT_NETWORK: network,
    NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS: contractAddress,
    NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL: indexerWs,
    NEXT_PUBLIC_ISSUER_API_URL: issuerUrl,
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
