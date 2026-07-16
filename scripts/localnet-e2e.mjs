#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contractDir = join(root, 'packages', 'contract');
const apiMain = join(root, 'apps', 'api', 'dist', 'main.js');
const envFile = join(root, '.env.local');
const defaultSecretFile = join(homedir(), '.midnight', 'gloam-user-secret.hex');

function capOutput(text, max = 1600) {
  const value = (text ?? '').trim();
  return value.length > max ? `${value.slice(0, max)}\n... output truncated ...` : value;
}

function parseDotEnv(path) {
  if (!existsSync(path)) return {};
  const entries = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const index = line.indexOf('=');
    if (index !== -1) entries[line.slice(0, index)] = line.slice(index + 1);
  }
  return entries;
}

function must(value, name) {
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function hexToBytes32(hex) {
  const clean = hex.trim().replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error('Expected exactly 32 bytes encoded as 64 hex characters');
  }
  return Uint8Array.from(Buffer.from(clean, 'hex'));
}

async function waitForHealth(baseUrl) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return true;
    } catch {
      // Keep waiting until the API starts or the deadline expires.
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
  const configuredTimeout = Number(process.env.GLOAM_PROOF_TIMEOUT_MS ?? '120000');
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 120_000;
  const child = spawnSync(command, [...prefix, '-y', 'midnight-wallet-cli@latest', ...args], {
    cwd: contractDir,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });

  if (child.error) {
    if (child.error.code === 'ETIMEDOUT') {
      throw new Error(
        [
          `midnight-wallet-cli timed out after ${Math.round(timeoutMs / 1000)}s`,
          'Check Docker localnet, indexer, proof server, wallet CLI, and the deployed Contract V1.1.',
          capOutput(child.stdout),
          capOutput(child.stderr),
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    throw child.error;
  }

  if (child.status !== 0) {
    throw new Error(
      [`midnight-wallet-cli exited with ${child.status}`, capOutput(child.stdout), capOutput(child.stderr)]
        .filter(Boolean)
        .join('\n'),
    );
  }
  return child.stdout.trim();
}

function parseLastJson(output) {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (lines[index].startsWith('{')) return JSON.parse(lines[index]);
  }
  throw new Error(`No JSON object found in CLI output: ${capOutput(output)}`);
}

async function ensureApi(baseUrl, env) {
  if (await waitForHealth(baseUrl)) return null;
  if (!existsSync(apiMain)) {
    throw new Error(
      'apps/api/dist/main.js not found. Run `corepack pnpm@9.12.3 --filter @gloam/api build` first.',
    );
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
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${url} failed with ${response.status}: ${text}`);
  return JSON.parse(text);
}

function e2eThreshold(incomeMajor) {
  const spread = incomeMajor > 2_000n ? incomeMajor - 1_000n : incomeMajor;
  return 1_000n + (BigInt(Date.now()) % spread);
}

async function main() {
  const localEnv = parseDotEnv(envFile);
  const apiPort = process.env.GLOAM_E2E_ISSUER_API_PORT ?? '3011';
  const apiUrl = process.env.GLOAM_E2E_ISSUER_API_URL ?? `http://127.0.0.1:${apiPort}`;
  const providerKeyFile = must(localEnv.PROVIDER_KEY_FILE, 'PROVIDER_KEY_FILE');
  const contractAddress = must(localEnv.MIDNIGHT_CONTRACT_ADDRESS, 'MIDNIGHT_CONTRACT_ADDRESS');
  const wallet = localEnv.MIDNIGHT_WALLET ?? 'gloam-dev';
  const network = localEnv.MIDNIGHT_NETWORK ?? 'undeployed';
  const indexerWsUri = localEnv.MIDNIGHT_INDEXER_WS_URL ?? 'ws://127.0.0.1:8088/api/v4/graphql/ws';
  const indexerUri = indexerWsUri.replace(/^ws/, 'http').replace(/\/ws$/, '');
  const secretFile = localEnv.GLOAM_USER_SECRET_FILE ?? defaultSecretFile;
  const incomeMajor = BigInt(process.env.GLOAM_E2E_INCOME ?? '8500');
  const thresholdMajor = process.env.GLOAM_E2E_THRESHOLD
    ? BigInt(process.env.GLOAM_E2E_THRESHOLD)
    : e2eThreshold(incomeMajor);
  const incomeMinor = incomeMajor * 100n;
  const thresholdMinor = thresholdMajor * 100n;
  const validUntil = BigInt(Math.floor(Date.now() / 1000) + 3_600);
  const requestScope = process.env.GLOAM_E2E_REQUEST_SCOPE_HEX
    ? hexToBytes32(process.env.GLOAM_E2E_REQUEST_SCOPE_HEX)
    : new Uint8Array(randomBytes(32));

  const secretHex = readFileSync(secretFile, 'utf8').trim();
  const userSecret = hexToBytes32(secretHex);
  const distIndex = join(contractDir, 'dist', 'index.js');
  if (!existsSync(distIndex)) {
    throw new Error(
      'packages/contract/dist/index.js not found. Run `corepack pnpm@9.12.3 --filter @gloam/contract build` first.',
    );
  }
  const { GloamReadClient, deriveClaimIdentity, bytesToHex } = await import(
    pathToFileURL(distIndex).href
  );
  const claimIdentity = deriveClaimIdentity(userSecret, requestScope);

  const apiProcess = await ensureApi(apiUrl, {
    API_PORT: apiPort,
    PROVIDER_KEY_FILE: providerKeyFile,
    GLOAM_DEV_ISSUER_ENABLED: 'true',
  });
  try {
    const attestation = await postJson(`${apiUrl}/attest`, {
      incomeMinor: incomeMinor.toString(),
      claimKey: claimIdentity.claimKeyHex,
      credentialType: 'MONTHLY_INCOME_BRL',
      validUntil: validUntil.toString(),
      providerId: 1,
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
        JSON.stringify({
          requestScope: Array.from(requestScope),
          thresholdMinor: `${thresholdMinor}n`,
        }),
        '--json',
      ],
      {
        GLOAM_USER_SECRET_HEX: secretHex,
        GLOAM_ATTESTED_INCOME_MINOR: attestation.incomeMinor,
        GLOAM_ATTESTATION_CREDENTIAL_TYPE: '1',
        GLOAM_ATTESTATION_VALID_UNTIL: attestation.validUntil,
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
    const claim = await readClient.readClaim(contractAddress, claimIdentity.claimKeyHex);
    if (claim === null) throw new Error(`Typed verifier read did not find ${claimIdentity.claimKeyHex}`);
    if (claim.thresholdMinor !== thresholdMinor) {
      throw new Error(`Typed verifier threshold ${claim.thresholdMinor} did not equal ${thresholdMinor}`);
    }
    if (claim.credentialType !== 1n || claim.validUntil !== validUntil || claim.providerId !== 1n) {
      throw new Error('Typed verifier metadata did not match type, validity, and provider expectations');
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          contract: contractAddress,
          wallet,
          network,
          requestScope: bytesToHex(requestScope),
          claimKey: claimIdentity.claimKeyHex,
          credentialType: 'MONTHLY_INCOME_BRL',
          thresholdMajor: thresholdMajor.toString(),
          thresholdMinor: thresholdMinor.toString(),
          validUntil: validUntil.toString(),
          providerId: attestation.providerId,
          call: parseLastJson(callOutput),
          state: parseLastJson(stateOutput),
        },
        null,
        2,
      ),
    );
  } finally {
    apiProcess?.kill();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
