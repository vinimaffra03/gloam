#!/usr/bin/env node
// Gloam preprod tooling built on @midnight-ntwrk/wallet-sdk.
//
// Usage (from repo root):
//   pnpm testnet:address                         # print faucet address; no sync
//   pnpm testnet:balance                         # sync + print balances
//   pnpm testnet:deploy                          # dust-register -> deploy -> registerProvider(1)
//   pnpm testnet:deploy -- --wait                # wait for faucet funds first
//
// Guardrails:
//   GLOAM_TESTNET_SYNC_TIMEOUT_MS caps wallet sync waits (default 120000).
//   GLOAM_TESTNET_HEAP_ABORT_MB exits before V8 OOM (default 1800).
//   GLOAM_ALLOW_TESTNET_DEPLOY=true is required to deploy outside `undeployed`.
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
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import * as Rx from 'rxjs';
import { assertNetworkDeployAllowed } from '../../../scripts/network-deploy-guard.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const contractDir = join(__dirname, '..');
const root = join(contractDir, '..', '..');

// Node's undici WebSocket confuses apollo subscriptions; use ws like zkloan does.
globalThis.WebSocket = WebSocket;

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

function positiveNumber(value, fallback) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const envFile = parseDotEnv(join(root, '.env.local'));
const env = { ...envFile, ...process.env };

const config = {
  networkId: env.GLOAM_TESTNET ?? 'preprod',
  indexer: env.GLOAM_TESTNET_INDEXER ?? 'https://indexer.preprod.midnight.network/api/v4/graphql',
  indexerWS: env.GLOAM_TESTNET_INDEXER_WS ?? 'wss://indexer.preprod.midnight.network/api/v4/graphql/ws',
  node: env.GLOAM_TESTNET_NODE ?? 'wss://rpc.preprod.midnight.network',
  proofServer: env.GLOAM_TESTNET_PROOF_SERVER ?? 'http://127.0.0.1:6300',
  syncTimeoutMs: positiveNumber(env.GLOAM_TESTNET_SYNC_TIMEOUT_MS, 120000),
  heapAbortMb: positiveNumber(env.GLOAM_TESTNET_HEAP_ABORT_MB, 1800),
};

const walletName = env.MIDNIGHT_WALLET ?? 'gloam-dev';
const walletFile = join(homedir(), '.midnight', 'wallets', `${walletName}.json`);
const providerKeyFile = env.PROVIDER_KEY_FILE;

const command = process.argv[2] ?? 'balance';
const waitForFaucet = process.argv.includes('--wait');

function loadSeedHex() {
  const data = JSON.parse(readFileSync(walletFile, 'utf8'));
  const seed = data.seed;
  if (!seed || !/^[0-9a-fA-F]+$/.test(seed)) {
    throw new Error(`Wallet file ${walletFile} has no usable hex seed`);
  }
  return seed;
}

function deriveKeys(seedHex) {
  const hd = HDWallet.fromSeed(Buffer.from(seedHex, 'hex'));
  if (hd.type !== 'seedOk') throw new Error('Failed to initialize HDWallet from seed');

  const derived = hd.hdWallet
    .selectAccount(0)
    .selectRoles([Roles.Zswap, Roles.NightExternal, Roles.Dust])
    .deriveKeysAt(0);
  if (derived.type !== 'keysDerived') throw new Error('Failed to derive wallet keys');
  hd.hdWallet.clear();
  return derived.keys;
}

function deriveAddress(seedHex) {
  const keys = deriveKeys(seedHex);
  return createKeystore(keys[Roles.NightExternal], config.networkId).getBech32Address().asString();
}

async function initWallet(seedHex) {
  const keys = deriveKeys(seedHex);
  const shieldedSecretKeys = ledger.ZswapSecretKeys.fromSeed(keys[Roles.Zswap]);
  const dustSecretKey = ledger.DustSecretKey.fromSeed(keys[Roles.Dust]);
  const unshieldedKeystore = createKeystore(keys[Roles.NightExternal], config.networkId);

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

function heapUsedMb() {
  return Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
}

function assertHeapRoom(label) {
  const used = heapUsedMb();
  if (used >= config.heapAbortMb) {
    throw new Error(
      `Preprod wallet ${label} aborted before V8 OOM: heap ${used}MB >= guard ${config.heapAbortMb}MB. ` +
      'Raise GLOAM_TESTNET_HEAP_ABORT_MB only if the machine has room, or retry after wallet/indexer sync pressure drops.',
    );
  }
}

function withTimeout(promise, timeoutMs, label) {
  let timeout;
  const timer = new Promise((_, reject) => {
    timeout = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs);
  });
  return Promise.race([promise, timer]).finally(() => clearTimeout(timeout));
}

const waitForSync = (wallet) =>
  withTimeout(
    Rx.firstValueFrom(
      wallet.state().pipe(
        Rx.throttleTime(1_000),
        Rx.tap((s) => {
          assertHeapRoom('sync');
          console.error(`[sync] synced=${s.isSynced} heap=${heapUsedMb()}MB`);
        }),
        Rx.filter((s) => s.isSynced),
      ),
    ),
    config.syncTimeoutMs,
    'Preprod wallet sync',
  );

async function balances(wallet) {
  const state = await Rx.firstValueFrom(wallet.state());
  const native = ledger.nativeToken().raw;
  const unshielded = state.unshielded?.balances[native] ?? 0n;
  const shielded = state.shielded?.balances[native] ?? 0n;
  return { unshielded, shielded, total: unshielded + shielded, dust: state.dust?.balance(new Date()) ?? 0n };
}

const waitForFunds = (wallet) =>
  withTimeout(
    Rx.firstValueFrom(
      wallet.state().pipe(
        Rx.throttleTime(10_000),
        Rx.tap((s) => {
          assertHeapRoom('funds wait');
          const native = ledger.nativeToken().raw;
          console.error(`[funds] waiting... unshielded=${s.unshielded?.balances[native] ?? 0n}`);
        }),
        Rx.filter((s) => s.isSynced),
        Rx.map((s) => {
          const native = ledger.nativeToken().raw;
          return (s.unshielded?.balances[native] ?? 0n) + (s.shielded?.balances[native] ?? 0n);
        }),
        Rx.filter((b) => b > 0n),
      ),
    ),
    config.syncTimeoutMs,
    'Preprod faucet funds wait',
  );

async function registerNightForDust(ctx) {
  const state = await Rx.firstValueFrom(ctx.wallet.state().pipe(Rx.filter((s) => s.isSynced)));
  const unregistered = state.unshielded?.availableCoins.filter((c) => c.meta.registeredForDustGeneration === false) ?? [];
  if (unregistered.length === 0) {
    const dust = state.dust?.balance(new Date()) ?? 0n;
    console.error(`[dust] nothing to register; dust=${dust}`);
    return dust > 0n;
  }
  console.error(`[dust] registering ${unregistered.length} NIGHT utxo(s) for dust generation...`);
  const recipe = await ctx.wallet.registerNightUtxosForDustGeneration(
    unregistered,
    ctx.unshieldedKeystore.getPublicKey(),
    (payload) => ctx.unshieldedKeystore.signData(payload),
  );
  const finalized = await ctx.wallet.finalizeRecipe(recipe);
  const txId = await ctx.wallet.submitTransaction(finalized);
  console.error(`[dust] registration tx ${txId}; waiting for dust...`);
  await withTimeout(
    Rx.firstValueFrom(
      ctx.wallet.state().pipe(
        Rx.throttleTime(5_000),
        Rx.tap((s) => {
          assertHeapRoom('dust wait');
          console.error(`[dust] balance=${s.dust?.balance(new Date()) ?? 0n}`);
        }),
        Rx.filter((s) => (s.dust?.balance(new Date()) ?? 0n) > 0n),
      ),
    ),
    config.syncTimeoutMs,
    'Preprod dust registration',
  );
  return true;
}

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

async function loadDeployModules() {
  const [
    contractPkg,
    compactJs,
    compactRuntime,
    publicData,
    proofProvider,
    zkConfig,
    contracts,
  ] = await Promise.all([
    import(pathToFileURL(join(contractDir, 'dist', 'index.js')).href),
    import('@midnight-ntwrk/midnight-js-protocol/compact-js'),
    import('@midnight-ntwrk/compact-runtime'),
    import('@midnight-ntwrk/midnight-js-indexer-public-data-provider'),
    import('@midnight-ntwrk/midnight-js-http-client-proof-provider'),
    import('@midnight-ntwrk/midnight-js-node-zk-config-provider'),
    import('@midnight-ntwrk/midnight-js-contracts'),
  ]);
  return {
    GloamCredential: contractPkg.GloamCredential,
    witnesses: contractPkg.witnesses,
    CompiledContract: compactJs.CompiledContract,
    ecMulGenerator: compactRuntime.ecMulGenerator,
    indexerPublicDataProvider: publicData.indexerPublicDataProvider,
    httpClientProofProvider: proofProvider.httpClientProofProvider,
    NodeZkConfigProvider: zkConfig.NodeZkConfigProvider,
    deployContract: contracts.deployContract,
    submitCallTx: contracts.submitCallTx,
  };
}

function formatFatal(err) {
  const message = err instanceof Error ? err.message : String(err);
  if (/timed out after/i.test(message)) {
    return `${message}. Preprod remains blocked until wallet sync completes successfully.`;
  }
  return message;
}

async function runDeploy(ctx, address) {
  let b = await balances(ctx.wallet);
  if (b.total === 0n) {
    if (!waitForFaucet) {
      console.error('[deploy] wallet has 0 tNIGHT. Fund it at https://faucet.preprod.midnight.network');
      console.error(`[deploy] address: ${address}`);
      console.error('[deploy] re-run with --wait to block until funds arrive.');
      process.exitCode = 1;
      return;
    }
    console.error('[deploy] waiting for faucet funds...');
    await waitForFunds(ctx.wallet);
    b = await balances(ctx.wallet);
  }
  console.error(`[deploy] balances unshielded=${b.unshielded} dust=${b.dust}`);

  const hasDust = await registerNightForDust(ctx);
  if (!hasDust) {
    console.error('[deploy] no DUST available to pay fees; aborting.');
    process.exitCode = 1;
    return;
  }

  if (!providerKeyFile) throw new Error('PROVIDER_KEY_FILE missing in .env.local');

  const {
    GloamCredential,
    witnesses,
    CompiledContract,
    ecMulGenerator,
    indexerPublicDataProvider,
    httpClientProofProvider,
    NodeZkConfigProvider,
    deployContract,
    submitCallTx,
  } = await loadDeployModules();

  const providerSk = BigInt(JSON.parse(readFileSync(providerKeyFile, 'utf8')).sk);
  const providerPk = ecMulGenerator(providerSk);

  const adminSecretFile = env.GLOAM_USER_SECRET_FILE ?? join(homedir(), '.midnight', 'gloam-user-secret.hex');
  const adminSecretHex = readFileSync(adminSecretFile, 'utf8').trim();
  const adminSecret = Uint8Array.from(Buffer.from(adminSecretHex, 'hex'));

  const privateStateId = 'gloamCredentialPrivateState';
  const initialPrivateState = {
    incomeMinor: 0n,
    credentialType: 1n,
    validUntil: 1n,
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

  console.error('[deploy] deploying credential contract (proof generation runs locally)...');
  const deployed = await deployContract(providers, {
    compiledContract,
    privateStateId,
    initialPrivateState,
  });
  const contractAddress = deployed.deployTxData.public.contractAddress;
  console.error(`[deploy] contract deployed at ${contractAddress}`);

  console.error('[deploy] registering provider 1 (issuer public key)...');
  await submitCallTx(providers, {
    compiledContract,
    contractAddress,
    circuitId: 'registerProvider',
    args: [1n, providerPk],
    privateStateId,
  });
  console.error('[deploy] provider 1 registered.');

  console.log('\n=== SUCCESS - update .env.local with: ===');
  console.log(`MIDNIGHT_NETWORK=${config.networkId}`);
  console.log(`MIDNIGHT_CONTRACT_ADDRESS=${contractAddress}`);
  console.log(`MIDNIGHT_NODE_URL=${config.node}`);
  console.log(`MIDNIGHT_INDEXER_WS_URL=${config.indexerWS}`);
  console.log(`NEXT_PUBLIC_MIDNIGHT_NETWORK=${config.networkId}`);
  console.log(`NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS=${contractAddress}`);
  console.log(`NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL=${config.indexerWS}`);
}

async function main() {
  setNetworkId(config.networkId);
  console.error(`[gloam] network=${config.networkId} wallet=${walletName} command=${command}`);
  assertNetworkDeployAllowed(command, config.networkId, env);

  const seedHex = loadSeedHex();
  const address = deriveAddress(seedHex);

  if (command === 'address') {
    console.log(JSON.stringify({ ok: true, network: config.networkId, wallet: walletName, address }, null, 2));
    return;
  }

  if (command !== 'balance' && command !== 'deploy') {
    console.error(`Unknown command: ${command} (use address | balance | deploy)`);
    process.exitCode = 2;
    return;
  }

  const ctx = await initWallet(seedHex);
  try {
    console.error(`[wallet] address=${address}`);
    console.error(`[sync] syncing with the network (timeout=${Math.round(config.syncTimeoutMs / 1000)}s, heapGuard=${config.heapAbortMb}MB)...`);
    await waitForSync(ctx.wallet);

    if (command === 'balance') {
      const b = await balances(ctx.wallet);
      console.log(JSON.stringify({
        ok: true,
        network: config.networkId,
        address,
        unshielded: b.unshielded.toString(),
        shielded: b.shielded.toString(),
        dust: b.dust.toString(),
      }, null, 2));
      return;
    }

    await runDeploy(ctx, address);
  } finally {
    await ctx.wallet.stop().catch((err) => {
      console.error(`[wallet] stop failed: ${err instanceof Error ? err.message : String(err)}`);
    });
  }
}

main().catch((err) => {
  console.error(formatFatal(err));
  process.exitCode = 1;
});
