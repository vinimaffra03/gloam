#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pureCircuits } from '../packages/contract/src/managed/credential/contract/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const contractDir = join(root, 'packages', 'contract');
const apiMain = join(root, 'apps', 'api', 'dist', 'main.js');
const envFile = join(root, '.env.local');
const defaultSecretFile = join(homedir(), '.midnight', 'gloam-user-secret.hex');
const contractRequire = createRequire(join(contractDir, 'package.json'));
const { CompactTypeBytes, transientHash } = await import(
  pathToFileURL(contractRequire.resolve('@midnight-ntwrk/compact-runtime')).href
);
const bytes32Type = new CompactTypeBytes(32);
const capOutput = (text, max = 1600) => {
  const value = (text ?? '').trim();
  return value.length > max ? `${value.slice(0, max)}\n... output truncated ...` : value;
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

function must(value, name) {
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function hexToBytes(hex) {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('GLOAM user secret must be 32 bytes encoded as 64 hex characters');
  }
  return Uint8Array.from(Buffer.from(hex, 'hex'));
}

async function waitForHealth(baseUrl) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return true;
    } catch {
      // Keep waiting until the API starts.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

function npxInvocation() {
  const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  if (existsSync(npxCli)) return { command: process.execPath, prefix: [npxCli] };
  return { command: 'npx', prefix: [] };
}

function runMidnight(args, env) {
  const { command, prefix } = npxInvocation();
  const timeoutMs = Number(process.env.GLOAM_PROOF_TIMEOUT_MS ?? '120000');
  const cp = spawnSync(command, [...prefix, '-y', 'midnight-wallet-cli@latest', ...args], {
    cwd: contractDir,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 120000,
    killSignal: 'SIGKILL',
  });
  if (cp.error) {
    if (cp.error.code === 'ETIMEDOUT') {
      throw new Error(
        [
          `midnight-wallet-cli timed out after ${Math.round((Number.isFinite(timeoutMs) ? timeoutMs : 120000) / 1000)}s`,
          'Localnet proof submission is not healthy yet. Check Docker localnet, indexer, proof server, wallet CLI, and contract deployment.',
          capOutput(cp.stdout),
          capOutput(cp.stderr),
        ].filter(Boolean).join('\n'),
      );
    }
    throw cp.error;
  }
  if (cp.status !== 0) {
    throw new Error(
      [
        `midnight-wallet-cli exited with ${cp.status}`,
        capOutput(cp.stdout),
        capOutput(cp.stderr),
      ].filter(Boolean).join('\n'),
    );
  }
  return cp.stdout.trim();
}

function parseLastJson(output) {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startsWith('{')) return JSON.parse(lines[i]);
  }
  throw new Error(`No JSON object found in CLI output: ${output}`);
}

async function ensureApi(baseUrl, env) {
  if (await waitForHealth(baseUrl)) return null;
  if (!existsSync(apiMain)) {
    throw new Error('apps/api/dist/main.js not found. Run `corepack pnpm@9.12.3 --filter @gloam/api build` first.');
  }

  const child = spawn(process.execPath, [apiMain], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'ignore'],
  });

  if (!(await waitForHealth(baseUrl))) {
    child.kill();
    throw new Error(`Issuer API did not become healthy at ${baseUrl}`);
  }

  return child;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${url} failed with ${res.status}: ${text}`);
  return JSON.parse(text);
}

function e2eThreshold(income) {
  const spread = income > 2000n ? income - 1000n : income;
  return 1000n + (BigInt(Date.now()) % spread);
}

async function main() {
  const localEnv = parseDotEnv(envFile);
  const apiPort = localEnv.API_PORT ?? '3001';
  const apiUrl = localEnv.NEXT_PUBLIC_ISSUER_API_URL ?? `http://localhost:${apiPort}`;
  const providerKeyFile = must(localEnv.PROVIDER_KEY_FILE, 'PROVIDER_KEY_FILE');
  const contractAddress = must(localEnv.MIDNIGHT_CONTRACT_ADDRESS, 'MIDNIGHT_CONTRACT_ADDRESS');
  const wallet = localEnv.MIDNIGHT_WALLET ?? 'gloam-dev';
  const network = localEnv.MIDNIGHT_NETWORK ?? 'undeployed';
  const indexerWsUri = localEnv.MIDNIGHT_INDEXER_WS_URL ?? 'ws://127.0.0.1:8088/api/v4/graphql/ws';
  const indexerUri = indexerWsUri.replace(/^ws/, 'http').replace(/\/ws$/, '');
  const secretFile = localEnv.GLOAM_USER_SECRET_FILE ?? defaultSecretFile;
  const pin = BigInt(process.env.GLOAM_E2E_PIN ?? '4321');
  const income = BigInt(process.env.GLOAM_E2E_INCOME ?? '8500');
  const threshold = process.env.GLOAM_E2E_THRESHOLD ? BigInt(process.env.GLOAM_E2E_THRESHOLD) : e2eThreshold(income);

  const secretHex = readFileSync(secretFile, 'utf8').trim();
  const userSecret = hexToBytes(secretHex);
  const holderPublicKey = pureCircuits.deriveUserPublicKey(userSecret, pin);
  const holderKeyHash = transientHash(bytes32Type, holderPublicKey);
  const distIndex = join(contractDir, 'dist', 'index.js');
  if (!existsSync(distIndex)) {
    throw new Error('packages/contract/dist/index.js not found. Run `corepack pnpm@9.12.3 --filter @gloam/contract build` first.');
  }
  const { GloamReadClient, bytesToHex } = await import(pathToFileURL(distIndex).href);
  const holderKeyHex = bytesToHex(holderPublicKey);

  const apiProcess = await ensureApi(apiUrl, {
    API_PORT: apiPort,
    PROVIDER_KEY_FILE: providerKeyFile,
  });

  try {
    const attestation = await postJson(`${apiUrl}/attest`, {
      income: income.toString(),
      holderKeyHash: holderKeyHash.toString(),
      providerId: 1,
    });

    const argsJson = JSON.stringify({
      secretPin: `${pin}n`,
      threshold: `${threshold}n`,
    });

    const callOutput = runMidnight(
      [
        'contract',
        'call',
        '--managed',
        'src\\managed\\credential',
        '--wallet',
        wallet,
        '--network',
        network,
        '--address',
        contractAddress,
        '--circuit',
        'proveIncomeAtLeast',
        '--args',
        argsJson,
        '--json',
      ],
      {
        GLOAM_USER_SECRET_HEX: secretHex,
        GLOAM_ATTESTED_INCOME: income.toString(),
        GLOAM_ATTESTATION_PROVIDER_ID: String(attestation.providerId),
        GLOAM_ATTESTATION_ANN_X: attestation.signature.announcement.x,
        GLOAM_ATTESTATION_ANN_Y: attestation.signature.announcement.y,
        GLOAM_ATTESTATION_RESPONSE: attestation.signature.response,
      },
    );

    const stateOutput = runMidnight(
      [
        'contract',
        'state',
        '--managed',
        'src\\managed\\credential',
        '--wallet',
        wallet,
        '--network',
        network,
        '--address',
        contractAddress,
        '--json',
      ],
      {},
    );

    const readClient = new GloamReadClient({ indexerUri, indexerWsUri, network });
    const typedThreshold = await readClient.readProvenThreshold(contractAddress, holderKeyHex);
    if (typedThreshold === null) {
      throw new Error(`Typed verifier read did not find a proof for holder key ${holderKeyHex}`);
    }
    if (typedThreshold < threshold) {
      throw new Error(`Typed verifier read returned ${typedThreshold}, below proof threshold ${threshold}`);
    }

    console.log(JSON.stringify({
      ok: true,
      contract: contractAddress,
      wallet,
      network,
      providerId: attestation.providerId,
      threshold: threshold.toString(),
      holderKeyHash: holderKeyHash.toString(),
      holderKey: holderKeyHex,
      typedVerifierThreshold: typedThreshold.toString(),
      call: parseLastJson(callOutput),
      state: parseLastJson(stateOutput),
    }, null, 2));
  } finally {
    apiProcess?.kill();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
