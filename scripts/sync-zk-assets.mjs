#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCompactArtifactManifest } from './compact-artifact-manifest.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const root = join(dirname(scriptPath), '..');
const managed = join(root, 'packages', 'contract', 'src', 'managed', 'credential');
const target = join(root, 'apps', 'web', 'public', 'zk', 'credential');

export function syncZkAssets(options = {}) {
  const required = options.required ?? false;
  const keys = join(managed, 'keys');
  const zkir = join(managed, 'zkir');
  if (!existsSync(keys) || !existsSync(zkir)) {
    const message = 'keys/zkir not found under managed/credential; run `pnpm contract:compile` first.';
    if (required) throw new Error(`[sync-zk-assets] ${message}`);
    console.warn(`[sync-zk-assets] ${message} Skipping for the non-wallet build.`);
    return false;
  }

  try {
    assertCompactArtifactManifest(root);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (required) throw error;
    console.warn(`[sync-zk-assets] ${detail} Skipping stale assets for the non-wallet build.`);
    return false;
  }

  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(keys, join(target, 'keys'), { recursive: true });
  cpSync(zkir, join(target, 'zkir'), { recursive: true });
  console.log('[sync-zk-assets] copied verified keys + zkir -> apps/web/public/zk/credential');
  return true;
}

const isMain = process.argv[1]
  && resolve(process.argv[1]).toLowerCase() === resolve(scriptPath).toLowerCase();
if (isMain) {
  try {
    syncZkAssets({
      required: process.argv.includes('--require') || process.env.GLOAM_REQUIRE_WALLET_ARTIFACTS === 'true',
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
