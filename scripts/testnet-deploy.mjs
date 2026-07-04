#!/usr/bin/env node
// Gloam testnet (preprod) deploy runbook, automated. EXPERIMENTAL:
// midnight-wallet-cli currently OOMs syncing wallet state on remote networks;
// an SDK-based deployer (wallet-sdk) is in progress to replace this script.
//
// Prereqs:
//   1. Wallet `gloam-dev` funded with tNIGHT on preprod (faucet:
//      https://faucet.preprod.midnight.network — use the mn_addr_preprod1... address).
//   2. Local proof server running (docker container, port 6300).
//   3. GLOAM_USER_SECRET_FILE + PROVIDER_KEY_FILE configured in .env.local
//      (same as localnet — the deployer secret becomes the on-chain admin).
//
// What it does: dust register (best effort) → contract deploy → registerProvider(1, issuerPk).
// Prints the new contract address + the .env.local lines to switch to preprod.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const contractDir = join(root, 'packages', 'contract');
const contractRequire = createRequire(join(contractDir, 'package.json'));
const { ecMulGenerator } = await import(
  pathToFileURL(contractRequire.resolve('@midnight-ntwrk/compact-runtime')).href
);

const NETWORK = process.env.GLOAM_TESTNET ?? 'preprod';
const INDEXER_WS = process.env.GLOAM_TESTNET_INDEXER_WS ?? 'wss://indexer.preprod.midnight.network/api/v4/graphql/ws';
const NODE_URL = process.env.GLOAM_TESTNET_NODE ?? 'wss://rpc.preprod.midnight.network';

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

function npxInvocation() {
  const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  if (existsSync(npxCli)) return { command: process.execPath, prefix: [npxCli] };
  return { command: process.platform === 'win32' ? 'npx.cmd' : 'npx', prefix: [] };
}

function runMidnight(args, env = {}, { allowFail = false } = {}) {
  const { command, prefix } = npxInvocation();
  const cp = spawnSync(command, [...prefix, '-y', 'midnight-wallet-cli@latest', ...args], {
    cwd: contractDir,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  const output = `${cp.stdout ?? ''}\n${cp.stderr ?? ''}`.trim();
  if (cp.status !== 0 && !allowFail) {
    throw new Error(`midnight-wallet-cli ${args[0]} ${args[1] ?? ''} failed (${cp.status}):\n${output.slice(-1500)}`);
  }
  return { status: cp.status, output };
}

function lastJson(output) {
  const lines = output.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startsWith('{')) {
      try { return JSON.parse(lines[i]); } catch { /* keep looking */ }
    }
  }
  return null;
}

const env = parseDotEnv(join(root, '.env.local'));
const wallet = env.MIDNIGHT_WALLET ?? 'gloam-dev';
const secretFile = env.GLOAM_USER_SECRET_FILE ?? join(homedir(), '.midnight', 'gloam-user-secret.hex');
const providerKeyFile = env.PROVIDER_KEY_FILE;
if (!providerKeyFile) throw new Error('PROVIDER_KEY_FILE missing in .env.local');

const adminSecretHex = readFileSync(secretFile, 'utf8').trim();
const providerSk = BigInt(JSON.parse(readFileSync(providerKeyFile, 'utf8')).sk);
const providerPk = ecMulGenerator(providerSk);

const netArgs = ['--wallet', wallet, '--network', NETWORK, '--indexer-ws', INDEXER_WS, '--node', NODE_URL];

console.log(`[1/3] dust register on ${NETWORK} (best effort)...`);
const dust = runMidnight(['dust', 'register', ...netArgs, '--json'], {}, { allowFail: true });
console.log(dust.status === 0 ? '  dust: ok' : `  dust: skipped/failed (may already be registered)\n  ${dust.output.slice(-300)}`);

console.log(`[2/3] deploying credential contract to ${NETWORK}...`);
const deploy = runMidnight(
  ['contract', 'deploy', '--managed', join('src', 'managed', 'credential'), ...netArgs, '--json'],
  { GLOAM_USER_SECRET_HEX: adminSecretHex },
);
const deployJson = lastJson(deploy.output);
const address = deployJson?.address ?? deployJson?.contractAddress;
if (!address) throw new Error(`deploy succeeded but no address in output:\n${deploy.output.slice(-800)}`);
console.log(`  contract: ${address}`);

console.log('[3/3] registering provider 1 (issuer public key)...');
runMidnight(
  [
    'contract', 'call', '--managed', join('src', 'managed', 'credential'), ...netArgs,
    '--address', address, '--circuit', 'registerProvider',
    '--args', JSON.stringify({ providerId: '1n', providerPk: { x: `${providerPk.x}n`, y: `${providerPk.y}n` } }),
    '--json',
  ],
  { GLOAM_USER_SECRET_HEX: adminSecretHex },
);
console.log('  provider 1 registered.');

console.log('\n=== SUCCESS — update .env.local with: ===');
console.log(`MIDNIGHT_NETWORK=${NETWORK}`);
console.log(`MIDNIGHT_CONTRACT_ADDRESS=${address}`);
console.log(`MIDNIGHT_NODE_URL=${NODE_URL}`);
console.log(`MIDNIGHT_INDEXER_WS_URL=${INDEXER_WS}`);
console.log(`NEXT_PUBLIC_MIDNIGHT_NETWORK=${NETWORK}`);
console.log(`NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS=${address}`);
