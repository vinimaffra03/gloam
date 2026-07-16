#!/usr/bin/env node
// Wallet-free verifier CLI for one request-scoped public income claim.
//
// Usage:
//   node scripts/verify-claim.mjs <claimKeyHex>
//   GLOAM_REQUEST_SCOPE_HEX=<scope> node scripts/verify-claim.mjs
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contractDir = join(root, 'packages', 'contract');
const contractRequire = createRequire(join(contractDir, 'package.json'));

if (typeof globalThis.WebSocket === 'undefined') {
  const { WebSocket } = await import(pathToFileURL(contractRequire.resolve('ws')).href);
  globalThis.WebSocket = WebSocket;
}

const { GloamReadClient, deriveClaimIdentity, hexToBytes32 } = await import(
  pathToFileURL(join(contractDir, 'dist', 'client.js')).href
);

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

const env = { ...parseDotEnv(join(root, '.env.local')), ...process.env };
const contractAddress = env.MIDNIGHT_CONTRACT_ADDRESS;
if (!contractAddress) throw new Error('MIDNIGHT_CONTRACT_ADDRESS missing in .env.local');

const indexerWsUri = env.MIDNIGHT_INDEXER_WS_URL ?? 'ws://localhost:8088/api/v4/graphql/ws';
const indexerUri = indexerWsUri.replace(/^ws/, 'http').replace(/\/ws$/, '');
const network = env.MIDNIGHT_NETWORK ?? 'undeployed';

let claimKeyHex = process.argv[2];
if (!claimKeyHex) {
  const requestScopeHex = env.GLOAM_REQUEST_SCOPE_HEX;
  if (!requestScopeHex) {
    throw new Error('Pass <claimKeyHex> or set GLOAM_REQUEST_SCOPE_HEX for an explicit request');
  }

  const secretFile =
    env.GLOAM_USER_SECRET_FILE ?? join(homedir(), '.midnight', 'gloam-user-secret.hex');
  const userSecret = hexToBytes32(readFileSync(secretFile, 'utf8').trim());
  claimKeyHex = deriveClaimIdentity(userSecret, hexToBytes32(requestScopeHex)).claimKeyHex;
  console.error(`[derived request claim key] ${claimKeyHex}`);
}

const client = new GloamReadClient({ indexerUri, indexerWsUri, network });
const ledgerState = await client.readLedger(contractAddress);
if (!ledgerState) {
  console.log(JSON.stringify({ ok: false, error: 'contract not found on indexer' }));
  process.exit(1);
}

const claim = await client.readClaim(contractAddress, claimKeyHex);
console.log(
  JSON.stringify(
    {
      ok: true,
      network,
      contract: contractAddress,
      claimKey: claimKeyHex,
      claim:
        claim === null
          ? null
          : {
              thresholdMinor: claim.thresholdMinor.toString(),
              credentialType:
                claim.credentialType === 1n ? 'MONTHLY_INCOME_BRL' : `UNKNOWN_${claim.credentialType}`,
              validUntil: claim.validUntil.toString(),
              providerId: claim.providerId.toString(),
            },
      ledger: {
        providers: ledgerState.providers.size().toString(),
        provenClaims: ledgerState.provenClaims.size().toString(),
        usedNullifiers: ledgerState.usedNullifiers.size().toString(),
      },
    },
    null,
    2,
  ),
);
