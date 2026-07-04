#!/usr/bin/env node
// Boots the web app in LACE mode on :3100 with the read path pointed at the
// LOCALNET indexer — used to smoke-test the browser WASM + on-chain read
// without needing the Lace extension (verifier flow is wallet-free).
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'apps', 'web');

// Keep ZK assets in sync (same as the predev hook).
spawnSync(process.execPath, [join(root, 'scripts', 'sync-zk-assets.mjs')], { stdio: 'inherit' });

// Invoke the Next binary directly via node — avoids .cmd spawn (EINVAL on Win).
const webRequire = createRequire(join(webDir, 'package.json'));
const nextBin = webRequire.resolve('next/dist/bin/next');

const child = spawn(process.execPath, [nextBin, 'dev', '-p', '3100'], {
  cwd: webDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_GLOAM_MODE: 'lace',
    NEXT_PUBLIC_MIDNIGHT_NETWORK: 'undeployed',
    NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS:
      'f5891002a17f3523635b02cceb18c7ae49268d519c0ec470e96e21b0557b40c4',
    NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
    NEXT_PUBLIC_ISSUER_API_URL: 'http://localhost:3001',
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
