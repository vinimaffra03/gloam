#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contractDir = join(root, 'packages', 'contract');
const envPath = join(root, '.env.local');

const command = process.argv[2] ?? 'deploy';
const wallet = process.env.MIDNIGHT_WALLET ?? parseDotEnv(envPath).MIDNIGHT_WALLET ?? 'gloam-dev';
const timeoutMs = positiveNumber(process.env.GLOAM_LOCALNET_TIMEOUT_MS, 180000);
const deployTimeoutMs = positiveNumber(process.env.GLOAM_LOCALNET_DEPLOY_TIMEOUT_MS, 300000);
const airdropNight = positiveNumber(process.env.GLOAM_LOCALNET_AIRDROP_NIGHT, 100000);
const minimumDust = positiveNumber(process.env.GLOAM_LOCALNET_MIN_DUST, 10);
const endpoints = {
  network: 'undeployed',
  node: 'ws://127.0.0.1:9944',
  indexer: 'http://127.0.0.1:8088/api/v4/graphql',
  indexerWs: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
  proofServer: 'http://127.0.0.1:6300',
};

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

function capOutput(text, max = 2200) {
  const value = (text ?? '').trim();
  return value.length > max ? `${value.slice(0, max)}\n... output truncated ...` : value;
}

function parseLastJson(output) {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startsWith('{')) return JSON.parse(lines[i]);
  }
  throw new Error(`No JSON object found in output:\n${capOutput(output)}`);
}

function run(commandName, args, options = {}) {
  const cp = spawnSync(commandName, args, {
    cwd: options.cwd ?? root,
    env: { ...process.env, ...options.env },
    encoding: 'utf8',
    timeout: options.timeoutMs ?? timeoutMs,
    killSignal: 'SIGKILL',
  });
  const label = [commandName, ...args].join(' ');
  if (cp.error) {
    if (cp.error.code === 'ETIMEDOUT') {
      throw new Error(`${label} timed out after ${Math.round((options.timeoutMs ?? timeoutMs) / 1000)}s\n${capOutput(cp.stdout)}\n${capOutput(cp.stderr)}`.trim());
    }
    throw cp.error;
  }
  if (cp.status !== 0 && !options.allowFailure) {
    throw new Error(`${label} exited with ${cp.status}\n${capOutput(cp.stdout)}\n${capOutput(cp.stderr)}`.trim());
  }
  return { stdout: cp.stdout ?? '', stderr: cp.stderr ?? '', status: cp.status ?? 0 };
}

function npxInvocation() {
  const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  if (existsSync(npxCli)) return { commandName: process.execPath, prefix: [npxCli] };
  return { commandName: 'npx', prefix: [] };
}

function runMidnight(args, options = {}) {
  const { commandName, prefix } = npxInvocation();
  return run(commandName, [...prefix, '-y', 'midnight-wallet-cli@latest', ...args], {
    cwd: contractDir,
    timeoutMs: options.timeoutMs ?? timeoutMs,
    allowFailure: options.allowFailure,
    env: options.env,
  });
}

function dockerInspect(name, format) {
  const result = run('docker', ['inspect', '-f', format, name], { timeoutMs: 15000, allowFailure: true });
  return result.status === 0 ? result.stdout.trim() : '';
}

async function waitForContainers() {
  const deadline = Date.now() + timeoutMs;
  const names = ['node', 'indexer', 'proof-server'];
  let lastStatus = '';
  while (Date.now() < deadline) {
    const statuses = names.map((name) => {
      const running = dockerInspect(name, '{{.State.Running}}') === 'true';
      const health = dockerInspect(name, '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}');
      return { name, running, health };
    });
    lastStatus = statuses.map((s) => `${s.name}: running=${s.running} health=${s.health}`).join('; ');
    const ready = statuses.every((s) => s.running && (s.health === 'healthy' || s.health === 'none'));
    if (ready) {
      console.error(`[localnet] containers ready: ${lastStatus}`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`Localnet containers did not become healthy within ${Math.round(timeoutMs / 1000)}s: ${lastStatus}`);
}

async function resetLocalnet() {
  console.error('[localnet] stopping localnet...');
  runMidnight(['localnet', 'down'], { allowFailure: true });
  console.error('[localnet] cleaning localnet state...');
  runMidnight(['localnet', 'clean']);
  console.error('[localnet] starting localnet...');
  try {
    runMidnight(['localnet', 'up'], { timeoutMs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/Command failed: sleep 3|sleep.+n.o . reconhecido/i.test(message)) {
      throw err;
    }
    console.error('[localnet] CLI hit the known Windows sleep helper issue after starting containers; checking Docker health...');
  }
  await waitForContainers();
}

function fundWallet() {
  console.error(`[localnet] clearing undeployed wallet cache for ${wallet}...`);
  runMidnight(['cache', 'clear', '--network', endpoints.network, '--wallet', wallet], { allowFailure: true });
  console.error(`[localnet] airdropping ${airdropNight} NIGHT to ${wallet}...`);
  runMidnight(['airdrop', String(airdropNight), '--wallet', wallet, '--json'], { timeoutMs });
  console.error(`[localnet] registering DUST for ${wallet}...`);
  runMidnight(['dust', 'register', '--wallet', wallet, '--indexer-ws', endpoints.indexerWs, '--json'], {
    timeoutMs,
  });
  const status = runMidnight(['dust', 'status', '--wallet', wallet, '--indexer-ws', endpoints.indexerWs, '--no-cache', '--json'], {
    timeoutMs,
  });
  console.error(capOutput(status.stdout, 1200));
  const parsed = parseLastJson(status.stdout);
  const dustBalance = Number(parsed.dustBalance ?? 0);
  if (parsed.registered !== true || parsed.dustAvailable !== true || !Number.isFinite(dustBalance) || dustBalance < minimumDust) {
    throw new Error(
      `Localnet DUST is not ready: registered=${String(parsed.registered)} dustAvailable=${String(parsed.dustAvailable)} dustBalance=${String(parsed.dustBalance ?? '0')} minimum=${minimumDust}`,
    );
  }
}

function updateEnvFile(contractAddress) {
  const existing = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  const updates = new Map([
    ['MIDNIGHT_NETWORK', endpoints.network],
    ['MIDNIGHT_WALLET', wallet],
    ['MIDNIGHT_CONTRACT_ADDRESS', contractAddress],
    ['MIDNIGHT_NODE_URL', endpoints.node],
    ['MIDNIGHT_INDEXER_WS_URL', endpoints.indexerWs],
    ['MIDNIGHT_PROOF_SERVER_URL', endpoints.proofServer],
    ['NEXT_PUBLIC_MIDNIGHT_NETWORK', endpoints.network],
    ['NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS', contractAddress],
    ['NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL', endpoints.indexerWs],
  ]);

  const seen = new Set();
  const lines = existing.split(/\r?\n/).map((line) => {
    const idx = line.indexOf('=');
    if (idx === -1) return line;
    const key = line.slice(0, idx);
    if (!updates.has(key)) return line;
    seen.add(key);
    return `${key}=${updates.get(key)}`;
  });

  for (const [key, value] of updates) {
    if (!seen.has(key)) lines.push(`${key}=${value}`);
  }

  writeFileSync(envPath, `${lines.filter((line, idx, arr) => line !== '' || idx < arr.length - 1).join('\n')}\n`);
}

function deployContract() {
  console.error('[localnet] deploying Gloam credential contract and registering provider 1...');
  const result = run(process.execPath, [join(root, 'packages', 'contract', 'scripts', 'testnet-sdk.mjs'), 'deploy'], {
    cwd: root,
    timeoutMs: deployTimeoutMs,
    env: {
      GLOAM_TESTNET: endpoints.network,
      GLOAM_TESTNET_INDEXER: endpoints.indexer,
      GLOAM_TESTNET_INDEXER_WS: endpoints.indexerWs,
      GLOAM_TESTNET_NODE: endpoints.node,
      GLOAM_TESTNET_PROOF_SERVER: endpoints.proofServer,
      GLOAM_TESTNET_SYNC_TIMEOUT_MS: process.env.GLOAM_TESTNET_SYNC_TIMEOUT_MS ?? '120000',
      MIDNIGHT_WALLET: wallet,
    },
  });
  const output = `${result.stdout}\n${result.stderr}`;
  const match = output.match(/MIDNIGHT_CONTRACT_ADDRESS=([0-9a-f]+)/);
  if (!match) {
    throw new Error(`Localnet deploy completed but no contract address was printed.\n${capOutput(output)}`);
  }
  updateEnvFile(match[1]);
  console.log(JSON.stringify({
    ok: true,
    network: endpoints.network,
    wallet,
    contractAddress: match[1],
    envUpdated: '.env.local',
  }, null, 2));
}

async function main() {
  if (command === 'reset') {
    await resetLocalnet();
    fundWallet();
    deployContract();
    return;
  }

  if (command === 'deploy') {
    await waitForContainers();
    fundWallet();
    deployContract();
    return;
  }

  console.error('Usage: pnpm localnet:reset | pnpm localnet:deploy');
  process.exitCode = 2;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
