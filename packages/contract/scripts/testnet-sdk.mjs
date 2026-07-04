#!/usr/bin/env node
// Gloam preprod tooling built on @midnight-ntwrk/wallet-sdk (the stack the
// official zkloan example uses for testnet) — replaces midnight-wallet-cli,
// which runs out of memory syncing remote networks.
//
// Usage (from repo root):
//   pnpm testnet:balance                          # sync + print balances (works with 0 funds)
//   pnpm testnet:deploy                           # dust-register -> deploy -> registerProvider(1)
//   pnpm testnet:deploy -- --wait                 # additionally waits for faucet funds first
//
// Reads the wallet seed from ~/.midnight/wallets/<name>.json (never logged).
// Lives inside packages/contract so Node's native ESM resolution finds the
// ESM-only Midnight packages (wallet-sdk has no `require` export condition).
// Port of examples/example-zkloan zkloan-credit-scorer-cli/src/api.ts patterns.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocket } from 'ws';
import {
  HDWallet, Roles, WalletFacade, ShieldedWallet, DustWallet, UnshieldedWallet,
  createKeystore, InMemoryTransactionHistoryStorage, WalletEntrySchema,
  PublicKey as UnshieldedPublicKey,
} from '@midnight-ntwrk/wallet-sdk';
import * as ledger from '@midnight-ntwrk/midnight-js-protocol/ledger';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/compact-js';
import { ecMulGenerator } from '@midnight-ntwrk/compact-runtime';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { deployContract, submitCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import * as Rx from 'rxjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const contractDir = join(__dirname, '..');
const root = join(contractDir, '..', '..');

// Node's undici WebSocket confuses apollo subscriptions; use ws like zkloan does.
globalThis.WebSocket = WebSocket;

const contractPkg = await import(pathToFileURL(join(contractDir, 'dist', 'index.js')).href);
const { GloamCredential, witnesses } = contractPkg;

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
function parseDotEnv(path) {
  if (!existsSync(path)) return {};
  const entries = {};
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    entries[line.slice(0, idx)] = line.slice(idx + 1);
  }
  return entries;
}

const envFile = parseDotEnv(join(root, '.env.local'));
const env = { ...envFile, ...process.env };

const config = {
  networkId: env.GLOAM_TESTNET ?? 'preprod',
  indexer: env.GLOAM_TESTNET_INDEXER ?? 'https://indexer.preprod.midnight.network/api/v4/graphql',
  indexerWS: env.GLOAM_TESTNET_INDEXER_WS ?? 'wss://indexer.preprod.midnight.network/api/v4/graphql/ws',
  node: env.GLOAM_TESTNET_NODE ?? 'wss://rpc.preprod.midnight.network',
  proofServer: env.GLOAM_TESTNET_PROOF_SERVER ?? 'http://127.0.0.1:6300',
};

const walletName = env.MIDNIGHT_WALLET ?? 'gloam-dev';
const walletFile = join(homedir(), '.midnight', 'wallets', `${walletName}.json`);
const providerKeyFile = env.PROVIDER_KEY_FILE;

const command = process.argv[2] ?? 'balance';
const waitForFaucet = process.argv.includes('--wait');

// ---------------------------------------------------------------------------
// Wallet bootstrap (port of zkloan initWalletWithSeed / buildWalletFromHexSeed)
// ---------------------------------------------------------------------------
function loadSeedHex() {
  const data = JSON.parse(readFileSync(walletFile, 'utf8'));
  const seed = data.seed;
  if (!seed || !/^[0-9a-fA-F]+$/.test(seed)) {
    throw new Error(`Wallet file ${walletFile} has no usable hex seed`);
  }
  return seed;
}

async function initWallet(seedHex) {
  const hd = HDWallet.fromSeed(Buffer.from(seedHex, 'hex'));
  if (hd.type !== 'seedOk') throw new Error('Failed to initialize HDWallet from seed');

  const derived = hd.hdWallet
    .selectAccount(0)
    .selectRoles([Roles.Zswap, Roles.NightExternal, Roles.Dust])
    .deriveKeysAt(0);
  if (derived.type !== 'keysDerived') throw new Error('Failed to derive wallet keys');
  hd.hdWallet.clear();

  const shieldedSecretKeys = ledger.ZswapSecretKeys.fromSeed(derived.keys[Roles.Zswap]);
  const dustSecretKey = ledger.DustSecretKey.fromSeed(derived.keys[Roles.Dust]);
  const unshieldedKeystore = createKeystore(derived.keys[Roles.NightExternal], config.networkId);

  const relayURL = new URL(config.node.replace(/^http/, 'ws'));
  const indexerClientConnection = { indexerHttpUrl: config.indexer, indexerWsUrl: config.indexerWS };
  const shieldedConfig = {
    networkId: config.networkId,
    indexerClientConnection,
    provingServerUrl: new URL(config.proofServer),
    relayURL,
    txHistoryStorage: new InMemoryTransactionHistoryStorage(WalletEntrySchema),
  };
  const unshieldedConfig = {
    networkId: config.networkId,
    indexerClientConnection,
    txHistoryStorage: new InMemoryTransactionHistoryStorage(WalletEntrySchema),
  };
  const dustConfig = {
    networkId: config.networkId,
    costParameters: { additionalFeeOverhead: 300_000_000_000_000n, feeBlocksMargin: 5 },
    indexerClientConnection,
    provingServerUrl: new URL(config.proofServer),
    relayURL,
    txHistoryStorage: new InMemoryTransactionHistoryStorage(WalletEntrySchema),
  };

  const facade = await WalletFacade.init({
    configuration: { ...shieldedConfig, ...unshieldedConfig, ...dustConfig },
    shielded: () => ShieldedWallet(shieldedConfig).startWithSecretKeys(shieldedSecretKeys),
    unshielded: () =>
      UnshieldedWallet(unshieldedConfig).startWithPublicKey(UnshieldedPublicKey.fromKeyStore(unshieldedKeystore)),
    dust: () => DustWallet(dustConfig).startWithSecretKey(dustSecretKey, ledger.LedgerParameters.initialParameters().dust),
  });
  await facade.start(shieldedSecretKeys, dustSecretKey);

  return { wallet: facade, shieldedSecretKeys, dustSecretKey, unshieldedKeystore };
}

const waitForSync = (wallet) =>
  Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(5_000),
      Rx.tap((s) => console.error(`[sync] synced=${s.isSynced}`)),
      Rx.filter((s) => s.isSynced),
    ),
  );

async function balances(wallet) {
  const state = await Rx.firstValueFrom(wallet.state());
  const native = ledger.nativeToken().raw;
  const unshielded = state.unshielded?.balances[native] ?? 0n;
  const shielded = state.shielded?.balances[native] ?? 0n;
  return { unshielded, shielded, total: unshielded + shielded, dust: state.dust?.balance(new Date()) ?? 0n };
}

const waitForFunds = (wallet) =>
  Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(10_000),
      Rx.tap((s) => {
        const native = ledger.nativeToken().raw;
        console.error(`[funds] waiting… unshielded=${s.unshielded?.balances[native] ?? 0n}`);
      }),
      Rx.filter((s) => s.isSynced),
      Rx.map((s) => {
        const native = ledger.nativeToken().raw;
        return (s.unshielded?.balances[native] ?? 0n) + (s.shielded?.balances[native] ?? 0n);
      }),
      Rx.filter((b) => b > 0n),
    ),
  );

async function registerNightForDust(ctx) {
  const state = await Rx.firstValueFrom(ctx.wallet.state().pipe(Rx.filter((s) => s.isSynced)));
  const unregistered = state.unshielded?.availableCoins.filter((c) => c.meta.registeredForDustGeneration === false) ?? [];
  if (unregistered.length === 0) {
    const dust = state.dust?.balance(new Date()) ?? 0n;
    console.error(`[dust] nothing to register; dust=${dust}`);
    return dust > 0n;
  }
  console.error(`[dust] registering ${unregistered.length} NIGHT utxo(s) for dust generation…`);
  const recipe = await ctx.wallet.registerNightUtxosForDustGeneration(
    unregistered,
    ctx.unshieldedKeystore.getPublicKey(),
    (payload) => ctx.unshieldedKeystore.signData(payload),
  );
  const finalized = await ctx.wallet.finalizeRecipe(recipe);
  const txId = await ctx.wallet.submitTransaction(finalized);
  console.error(`[dust] registration tx ${txId}; waiting for dust…`);
  await Rx.firstValueFrom(
    ctx.wallet.state().pipe(
      Rx.throttleTime(5_000),
      Rx.tap((s) => console.error(`[dust] balance=${s.dust?.balance(new Date()) ?? 0n}`)),
      Rx.filter((s) => (s.dust?.balance(new Date()) ?? 0n) > 0n),
    ),
  );
  return true;
}

// Wallet+Midnight provider bridge for midnight-js (port of zkloan L330-367).
async function walletMidnightProvider(ctx) {
  await Rx.firstValueFrom(ctx.wallet.state().pipe(Rx.filter((s) => s.isSynced)));
  return {
    getCoinPublicKey: () => ctx.shieldedSecretKeys.coinPublicKey,
    getEncryptionPublicKey: () => ctx.shieldedSecretKeys.encryptionPublicKey,
    async balanceTx(tx, ttl) {
      const recipe = await ctx.wallet.balanceUnboundTransaction(
        tx,
        { shieldedSecretKeys: ctx.shieldedSecretKeys, dustSecretKey: ctx.dustSecretKey },
        { ttl: ttl ?? new Date(Date.now() + 30 * 60 * 1000) },
      );
      return ctx.wallet.finalizeRecipe(recipe);
    },
    async submitTx(tx) {
      return ctx.wallet.submitTransaction(tx);
    },
  };
}

// Minimal in-memory private state provider (deploy/registerProvider only).
function inMemoryPrivateStateProvider() {
  const states = new Map();
  const signingKeys = new Map();
  let addr = null;
  const k = (key) => (addr ? `${addr}:${key}` : key);
  return {
    setContractAddress(a) { addr = a; },
    async get(key) { return states.get(k(key)) ?? null; },
    async set(key, value) { states.set(k(key), value); },
    async remove(key) { states.delete(k(key)); },
    async clear() { states.clear(); },
    async setSigningKey(a, s) { signingKeys.set(a, s); },
    async getSigningKey(a) { return signingKeys.get(a) ?? null; },
    async removeSigningKey(a) { signingKeys.delete(a); },
    async clearSigningKeys() { signingKeys.clear(); },
    async exportPrivateStates() { throw new Error('not supported'); },
    async importPrivateStates() { throw new Error('not supported'); },
  };
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
setNetworkId(config.networkId);
console.error(`[gloam] network=${config.networkId} wallet=${walletName}`);

const ctx = await initWallet(loadSeedHex());
const address = ctx.unshieldedKeystore.getBech32Address().asString();
console.error(`[wallet] address=${address}`);
console.error('[sync] syncing with the network (first sync can take a few minutes)…');
await waitForSync(ctx.wallet);

if (command === 'balance') {
  const b = await balances(ctx.wallet);
  console.log(JSON.stringify({
    ok: true, network: config.networkId, address,
    unshielded: b.unshielded.toString(), shielded: b.shielded.toString(), dust: b.dust.toString(),
  }, null, 2));
  await ctx.wallet.stop();
  process.exit(0);
}

if (command !== 'deploy') {
  console.error(`Unknown command: ${command} (use balance | deploy)`);
  process.exit(2);
}

let b = await balances(ctx.wallet);
if (b.total === 0n) {
  if (!waitForFaucet) {
    console.error(`[deploy] wallet has 0 tNIGHT. Fund it at https://faucet.preprod.midnight.network`);
    console.error(`[deploy] address: ${address}`);
    console.error('[deploy] re-run with --wait to block until funds arrive.');
    await ctx.wallet.stop();
    process.exit(1);
  }
  console.error('[deploy] waiting for faucet funds…');
  await waitForFunds(ctx.wallet);
  b = await balances(ctx.wallet);
}
console.error(`[deploy] balances unshielded=${b.unshielded} dust=${b.dust}`);

const hasDust = await registerNightForDust(ctx);
if (!hasDust) {
  console.error('[deploy] no DUST available to pay fees; aborting.');
  await ctx.wallet.stop();
  process.exit(1);
}

if (!providerKeyFile) throw new Error('PROVIDER_KEY_FILE missing in .env.local');
const providerSk = BigInt(JSON.parse(readFileSync(providerKeyFile, 'utf8')).sk);
const providerPk = ecMulGenerator(providerSk);

const adminSecretFile = env.GLOAM_USER_SECRET_FILE ?? join(homedir(), '.midnight', 'gloam-user-secret.hex');
const adminSecretHex = readFileSync(adminSecretFile, 'utf8').trim();
const adminSecret = Uint8Array.from(Buffer.from(adminSecretHex, 'hex'));

const PRIVATE_STATE_ID = 'gloamCredentialPrivateState';
const initialPrivateState = {
  accruedIncome: 0n,
  attestationSignature: { announcement: { x: 0n, y: 0n }, response: 0n },
  attestationProviderId: 0n,
  userSecretKey: adminSecret,
};

const managedPath = join(contractDir, 'src', 'managed', 'credential');
const zkConfigProvider = new NodeZkConfigProvider(managedPath);
const wm = await walletMidnightProvider(ctx);
const providers = {
  privateStateProvider: inMemoryPrivateStateProvider(),
  publicDataProvider: indexerPublicDataProvider(config.indexer, config.indexerWS),
  zkConfigProvider,
  proofProvider: httpClientProofProvider(config.proofServer, zkConfigProvider),
  walletProvider: wm,
  midnightProvider: wm,
};

const compiledContract = CompiledContract.make('credential', GloamCredential.Contract).pipe(
  CompiledContract.withWitnesses(witnesses),
  CompiledContract.withCompiledFileAssets(managedPath),
);

console.error('[deploy] deploying credential contract (proof generation runs locally)…');
const deployed = await deployContract(providers, {
  compiledContract,
  privateStateId: PRIVATE_STATE_ID,
  initialPrivateState,
});
const contractAddress = deployed.deployTxData.public.contractAddress;
console.error(`[deploy] contract deployed at ${contractAddress}`);

console.error('[deploy] registering provider 1 (issuer public key)…');
await submitCallTx(providers, {
  compiledContract,
  contractAddress,
  circuitId: 'registerProvider',
  args: [1n, providerPk],
  privateStateId: PRIVATE_STATE_ID,
});
console.error('[deploy] provider 1 registered.');

console.log('\n=== SUCCESS — update .env.local with: ===');
console.log(`MIDNIGHT_NETWORK=${config.networkId}`);
console.log(`MIDNIGHT_CONTRACT_ADDRESS=${contractAddress}`);
console.log(`MIDNIGHT_NODE_URL=${config.node}`);
console.log(`MIDNIGHT_INDEXER_WS_URL=${config.indexerWS}`);
console.log(`NEXT_PUBLIC_MIDNIGHT_NETWORK=${config.networkId}`);
console.log(`NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS=${contractAddress}`);
console.log(`NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL=${config.indexerWS}`);

await ctx.wallet.stop();
process.exit(0);
