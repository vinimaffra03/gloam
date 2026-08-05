#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCompactArtifactManifest } from './compact-artifact-manifest.mjs';
import { syncZkAssets } from './sync-zk-assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webDirectory = join(root, 'apps', 'web');

function parseDotEnv(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(readFileSync(path, 'utf8').split(/\r?\n/).flatMap((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) return [];
    const index = line.indexOf('=');
    return [[line.slice(0, index), line.slice(index + 1)]];
  }));
}

const environment = {
  ...parseDotEnv(join(root, '.env.local')),
  ...process.env,
  GLOAM_REQUIRE_WALLET_ARTIFACTS: 'true',
  NEXT_PUBLIC_GLOAM_PRODUCT_PROOF_MODE: 'wallet',
};

for (const name of ['NEXT_PUBLIC_MIDNIGHT_NETWORK', 'NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS']) {
  if (!environment[name]?.trim()) throw new Error(`${name} is required for build:wallet.`);
}

assertCompactArtifactManifest(root);
syncZkAssets({ required: true });

const next = join(webDirectory, 'node_modules', 'next', 'dist', 'bin', 'next');
const result = spawnSync(process.execPath, [next, 'build'], {
  cwd: webDirectory,
  env: environment,
  stdio: 'inherit',
  windowsHide: true,
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
