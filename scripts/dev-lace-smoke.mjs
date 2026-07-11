#!/usr/bin/env node
// Automated Lace-mode smoke. It starts the web app with env-driven
// contract/indexer values, verifies /demo renders, then always stops the server.
// This does not claim public preprod/Lace is live.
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

function positiveNumber(value, fallback) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function killProcessTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // Already stopped.
  }
}

async function waitForDemo(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not attempted';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      const body = await res.text();
      if (res.ok && body.includes('Ana wants to rent a R$2,000 apartment')) {
        return { status: res.status, body };
      }
      lastError = `HTTP ${res.status}; body missing expected demo story`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Lace smoke did not render ${url} within ${Math.round(timeoutMs / 1000)}s: ${lastError}`);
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
const timeoutMs = positiveNumber(envFile.GLOAM_LACE_SMOKE_TIMEOUT_MS, 60000);
const url = `http://127.0.0.1:${port}/demo`;

if (!contractAddress) {
  console.error('Missing NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS or MIDNIGHT_CONTRACT_ADDRESS for Lace smoke.');
  process.exit(1);
}
if (!indexerWs) {
  console.error('Missing NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL or MIDNIGHT_INDEXER_WS_URL for Lace smoke.');
  process.exit(1);
}

const sync = spawnSync(process.execPath, [join(root, 'scripts', 'sync-zk-assets.mjs')], { stdio: 'inherit' });
if (sync.status !== 0) process.exit(sync.status ?? 1);

const webRequire = createRequire(join(webDir, 'package.json'));
const nextBin = webRequire.resolve('next/dist/bin/next');
const child = spawn(process.execPath, [nextBin, 'dev', '-p', port], {
  cwd: webDir,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  env: {
    ...process.env,
    NEXT_PUBLIC_GLOAM_MODE: 'lace',
    NEXT_PUBLIC_MIDNIGHT_NETWORK: network,
    NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS: contractAddress,
    NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL: indexerWs,
    NEXT_PUBLIC_ISSUER_API_URL: issuerUrl,
  },
});

let output = '';
child.stdout?.on('data', (chunk) => { output = `${output}${chunk.toString('utf8')}`.slice(-8000); });
child.stderr?.on('data', (chunk) => { output = `${output}${chunk.toString('utf8')}`.slice(-8000); });

try {
  const result = await waitForDemo(url, timeoutMs);
  console.log(JSON.stringify({
    ok: true,
    url,
    status: result.status,
    mode: 'lace',
    network,
    contractAddress,
  }, null, 2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  if (output.trim()) console.error(output.trim());
  process.exitCode = 1;
} finally {
  killProcessTree(child.pid);
}
