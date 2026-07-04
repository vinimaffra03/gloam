#!/usr/bin/env node
// Gloam verifier CLI — reads the PUBLIC proven threshold for a holder key from
// the on-chain ledger via the indexer (typed client). Wallet-free; sees only
// what any verifier can see: the highest proven threshold, never the value.
//
// Usage:
//   node scripts/verify-claim.mjs                 # derives demo holder (secret file + PIN 4321)
//   node scripts/verify-claim.mjs <holderKeyHex>  # verifies an arbitrary holder key
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const contractDir = join(root, 'packages', 'contract');
const contractRequire = createRequire(join(contractDir, 'package.json'));

// Node 22 ships global WebSocket; provide ws as fallback for indexer subscriptions.
if (typeof globalThis.WebSocket === 'undefined') {
  const { WebSocket } = await import(pathToFileURL(contractRequire.resolve('ws')).href);
  globalThis.WebSocket = WebSocket;
}

const { GloamReadClient, deriveHolderIdentity, hexToBytes32, bytesToHex } = await import(
  pathToFileURL(join(contractDir, 'dist', 'client.js')).href
);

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

const env = parseDotEnv(join(root, '.env.local'));
const contractAddress = env.MIDNIGHT_CONTRACT_ADDRESS;
if (!contractAddress) throw new Error('MIDNIGHT_CONTRACT_ADDRESS missing in .env.local');

const wsUri = env.MIDNIGHT_INDEXER_WS_URL ?? 'ws://localhost:8088/api/v4/graphql/ws';
const httpUri = wsUri.replace(/^ws/, 'http').replace(/\/ws$/, '');
const network = env.MIDNIGHT_NETWORK ?? 'undeployed';

let holderKeyHex = process.argv[2];
if (!holderKeyHex) {
  // Demo default: derive the localnet demo holder from the local secret file.
  const secretFile = env.GLOAM_USER_SECRET_FILE ?? join(homedir(), '.midnight', 'gloam-user-secret.hex');
  const secretHex = readFileSync(secretFile, 'utf8').trim();
  const secret = hexToBytes32(secretHex);
  const pin = BigInt(process.env.GLOAM_E2E_PIN ?? '4321');
  const identity = deriveHolderIdentity(secret, pin);
  holderKeyHex = identity.publicKeyHex;
  console.log(`[derived demo holder key] ${holderKeyHex}`);
}

const client = new GloamReadClient({ indexerUri: httpUri, indexerWsUri: wsUri, network });
const ledgerState = await client.readLedger(contractAddress);
if (!ledgerState) {
  console.log(JSON.stringify({ ok: false, error: 'contract not found on indexer' }));
  process.exit(1);
}

const threshold = await client.readProvenThreshold(contractAddress, holderKeyHex);
console.log(JSON.stringify({
  ok: true,
  network,
  contract: contractAddress,
  holderKey: holderKeyHex,
  provenThreshold: threshold === null ? null : threshold.toString(),
  ledger: {
    providers: ledgerState.providers.size().toString(),
    provenThreshold: ledgerState.provenThreshold.size().toString(),
    usedNullifiers: ledgerState.usedNullifiers.size().toString(),
  },
}, null, 2));
process.exit(0);
