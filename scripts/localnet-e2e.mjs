#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { midnightWalletInvocation } from './midnight-wallet-cli.mjs';
import { buildApiServerEnv, discoverLocalSupabaseEnv } from './e2e-server-env.mjs';
import { minimalChildEnv } from './process-env.mjs';
import { submitWithReplayCheck } from './replay-check.mjs';
import { redactWitnessOutput, safeWitnessFailureOutput } from './witness-redaction.mjs';
import { assertCompactArtifactManifest } from './compact-artifact-manifest.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const root = join(dirname(scriptPath), '..');
const contractDir = join(root, 'packages', 'contract');
const apiMain = join(root, 'apps', 'api', 'dist', 'main.js');
const envFile = join(root, '.env.local');
const defaultSecretFile = join(homedir(), '.midnight', 'gloam-user-secret.hex');
let activeWitnessEnv = {};

assertCompactArtifactManifest(root);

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

function runMidnight(args, env) {
  const invocation = midnightWalletInvocation(args);
  const configuredTimeout = Number(process.env.GLOAM_PROOF_TIMEOUT_MS ?? '120000');
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 120_000;
  const child = spawnSync(invocation.command, invocation.args, {
    cwd: contractDir,
    env: minimalChildEnv(env),
    encoding: 'utf8',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });

  if (child.error) {
    if (child.error.code === 'ETIMEDOUT') {
      const safeOutput = safeWitnessFailureOutput(child.stdout, child.stderr, env);
      throw new Error(
        [
          `midnight-wallet-cli timed out after ${Math.round(timeoutMs / 1000)}s`,
          'Check Docker localnet, indexer, proof server, wallet CLI, and the deployed Contract V1.1.',
          capOutput(safeOutput),
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    throw new Error(redactWitnessOutput(child.error.message, env));
  }

  if (child.status !== 0) {
    const safeOutput = safeWitnessFailureOutput(child.stdout, child.stderr, env);
    throw new Error(
      [`midnight-wallet-cli exited with ${child.status}`, capOutput(safeOutput)]
        .filter(Boolean)
        .join('\n'),
    );
  }
  return child.stdout.trim();
}

function normalizePublicValue(value) {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('hex');
  if (Array.isArray(value)) return value.map(normalizePublicValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, normalizePublicValue(item)]),
    );
  }
  return value;
}

async function readTypedLedgerSnapshot(readClient, contractAddress, claimKey, bytesToHex) {
  const ledger = await readClient.readLedger(contractAddress);
  if (ledger === null) throw new Error('Typed verifier read did not find the deployed contract');

  const providers = Array.from(ledger.providers, ([providerId, publicKey]) => [
    providerId.toString(),
    normalizePublicValue(publicKey),
  ]).sort(([left], [right]) => left.localeCompare(right));
  const provenClaims = Array.from(ledger.provenClaims, ([key, claim]) => [
    bytesToHex(key),
    normalizePublicValue(claim),
  ]).sort(([left], [right]) => left.localeCompare(right));
  const usedNullifiers = Array.from(ledger.usedNullifiers, (nullifier) => bytesToHex(nullifier)).sort();
  const targetClaim = ledger.provenClaims.member(claimKey)
    ? normalizePublicValue(ledger.provenClaims.lookup(claimKey))
    : null;

  return {
    employerAdmin: normalizePublicValue(ledger.employerAdmin),
    providers,
    provenClaims,
    usedNullifiers,
    counts: {
      providers: ledger.providers.size().toString(),
      provenClaims: ledger.provenClaims.size().toString(),
      usedNullifiers: ledger.usedNullifiers.size().toString(),
    },
    targetClaim,
  };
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
    env: minimalChildEnv(env),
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
  const supabase = discoverLocalSupabaseEnv(process.env);

  const apiProcess = await ensureApi(
    apiUrl,
    buildApiServerEnv({
      nodeEnv: 'development',
      apiPort,
      databaseUrl: must(supabase.databaseUrl, 'Supabase database URL'),
      webUrl: apiUrl,
      supabaseUrl: must(supabase.apiUrl, 'Supabase API URL'),
      supabasePublishableKey: must(supabase.publishableKey, 'Supabase publishable key'),
      providerKeyFile,
      devIssuerEnabled: 'true',
    }),
  );
  try {
    const attestation = await postJson(`${apiUrl}/attest`, {
      incomeMinor: incomeMinor.toString(),
      claimKey: claimIdentity.claimKeyHex,
      credentialType: 'MONTHLY_INCOME_BRL',
      validUntil: validUntil.toString(),
      providerId: 1,
    });

    const callArgs = [
        'contract',
        'call',
        '--managed',
        'src/managed/credential',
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
      ];
    const witnessEnv = {
      GLOAM_USER_SECRET_HEX: secretHex,
      GLOAM_ATTESTED_INCOME_MINOR: attestation.incomeMinor,
      GLOAM_ATTESTATION_CREDENTIAL_TYPE: '1',
      GLOAM_ATTESTATION_VALID_UNTIL: attestation.validUntil,
      GLOAM_ATTESTATION_PROVIDER_ID: String(attestation.providerId),
      GLOAM_ATTESTATION_ANN_X: attestation.signature.announcement.x,
      GLOAM_ATTESTATION_ANN_Y: attestation.signature.announcement.y,
      GLOAM_ATTESTATION_RESPONSE: attestation.signature.response,
    };
    activeWitnessEnv = witnessEnv;
    const readClient = new GloamReadClient({ indexerUri, indexerWsUri, network });
    const { replayError, beforeState, afterState } = await submitWithReplayCheck(
      runMidnight,
      callArgs,
      witnessEnv,
      {
        readState: () =>
          readTypedLedgerSnapshot(
            readClient,
            contractAddress,
            claimIdentity.claimKey,
            bytesToHex,
          ),
      },
    );
    console.error(`[localnet-e2e] replay rejected by contract: ${replayError}`);

    const claim = afterState.targetClaim;
    if (claim === null) throw new Error(`Typed verifier read did not find ${claimIdentity.claimKeyHex}`);
    if (BigInt(claim.thresholdMinor) !== thresholdMinor) {
      throw new Error(`Typed verifier threshold ${claim.thresholdMinor} did not equal ${thresholdMinor}`);
    }
    if (
      BigInt(claim.credentialType) !== 1n ||
      BigInt(claim.validUntil) !== validUntil ||
      BigInt(claim.providerId) !== 1n
    ) {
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
          replayRejected: true,
          replayAssertion: replayError,
          typedLedgerBeforeReplay: beforeState,
          typedLedgerAfterReplay: afterState,
        },
        null,
        2,
      ),
    );
  } finally {
    apiProcess?.kill();
  }
}

const isMain =
  process.argv[1] && resolve(process.argv[1]).toLowerCase() === resolve(scriptPath).toLowerCase();
if (isMain) {
  main().catch((error) => {
    console.error(
      redactWitnessOutput(error instanceof Error ? error.message : String(error), activeWitnessEnv),
    );
    process.exitCode = 1;
  });
}
