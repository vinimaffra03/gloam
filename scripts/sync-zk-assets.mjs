#!/usr/bin/env node
// Copies the Compact ZK artifacts (prover/verifier keys + zkir) into the web
// app's public dir so the browser (FetchZkConfigProvider / withCompiledFileAssets)
// can fetch them at {origin}/zk/credential/keys/* and /zk/credential/zkir/*.
// The target dir is gitignored — regenerate with `pnpm --filter @gloam/contract compact`.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const managed = join(root, 'packages', 'contract', 'src', 'managed', 'credential');
const target = join(root, 'apps', 'web', 'public', 'zk', 'credential');

const keys = join(managed, 'keys');
const zkir = join(managed, 'zkir');

if (!existsSync(keys) || !existsSync(zkir)) {
  console.warn('[sync-zk-assets] keys/zkir not found under managed/credential — run `pnpm --filter @gloam/contract compact` first. Skipping.');
  process.exit(0);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(keys, join(target, 'keys'), { recursive: true });
cpSync(zkir, join(target, 'zkir'), { recursive: true });
console.log('[sync-zk-assets] copied keys + zkir -> apps/web/public/zk/credential');
