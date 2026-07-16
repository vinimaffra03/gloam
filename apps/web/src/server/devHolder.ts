// Dev-holder agent — LOCALNET DEMO ONLY.
//
// In production Midnight architecture the holder's wallet + proof server produce
// the ZK proof client-side (Lace / DApp connector mode). For the localnet demo,
// this module plays the "holder machine" role on THIS machine: it keeps the
// holder secret + issuer attestation in local files under ~/.midnight/, spawns
// the proof through the LOCAL proof server, and never sends witness data to the
// issuer API (which only sees the request-scoped fields that it signs).
//
// Guard: refuses to run unless the configured network is 'undeployed' (localnet).
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import {
  GloamReadClient,
  deriveClaimIdentity,
  hexToBytes32,
  type GloamPublicIncomeClaim,
  type GloamNetwork,
} from '@gloam/contract';
import { attestationResponseSchema } from '@gloam/domain';
import {
  DEMO_CREDENTIAL_TYPE,
  DEMO_CREDENTIAL_TYPE_CODE,
  DEMO_PROVIDER_ID,
  createDemoValidUntil,
} from '@/lib/demoContract';

interface ChainConfig {
  network: GloamNetwork;
  contractAddress: string;
  wallet: string;
  indexerUri: string;
  indexerWsUri: string;
  issuerApiUrl: string;
  secretFile: string;
}

interface StoredAttestation {
  incomeMinor: string;
  requestScope: string;
  claimKey: string;
  credentialType: typeof DEMO_CREDENTIAL_TYPE;
  validUntil: string;
  providerId: number;
  annX: string;
  annY: string;
  response: string;
}

export class DevHolderError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: string,
  ) {
    super(message);
    this.name = 'DevHolderError';
  }
}

const DEFAULT_PROOF_TIMEOUT_MS = 120_000;

function proofTimeoutMs(): number {
  const raw = Number(process.env.GLOAM_PROOF_TIMEOUT_MS ?? DEFAULT_PROOF_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PROOF_TIMEOUT_MS;
}

function appendCapped(current: string, chunk: string, max = 20_000): string {
  const next = current + chunk;
  return next.length > max ? next.slice(-max) : next;
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.on('error', () => undefined);
    return;
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Process may already have exited.
  }
}

function runMidnightCli(command: string, args: string[], env: Record<string, string>): Promise<{ output: string; status: number | null }> {
  const timeoutMs = proofTimeoutMs();

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const child = spawn(command, args, {
      cwd: contractDir(),
      env: { ...process.env, ...env },
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
      try {
        child.kill('SIGKILL');
      } catch {
        // The process tree killer may have already won the race.
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = appendCapped(stdout, chunk.toString('utf8'));
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = appendCapped(stderr, chunk.toString('utf8'));
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      const output = `${stdout}\n${stderr}`.trim();
      if (timedOut) {
        reject(new DevHolderError(
          'LOCALNET_PROOF_TIMEOUT',
          `Localnet proof generation timed out after ${Math.round(timeoutMs / 1000)}s. Check Docker localnet, indexer, proof server, and wallet CLI health before trying again.`,
          output,
        ));
        return;
      }
      resolve({ output, status });
    });
  });
}

// Merge every .env.local from cwd up to the monorepo root (deeper files win),
// so apps/web/.env.local (NEXT_PUBLIC_*) coexists with the root chain config.
function loadEnvChain(): Record<string, string> {
  const merged: Record<string, string> = {};
  let dir = process.cwd();
  for (let i = 0; i < 4; i += 1) {
    const candidate = join(dir, '.env.local');
    if (existsSync(candidate)) {
      for (const [k, v] of Object.entries(parseDotEnv(candidate))) {
        if (!(k in merged)) merged[k] = v;
      }
    }
    dir = dirname(dir);
  }
  return merged;
}

function parseDotEnv(path: string): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    entries[line.slice(0, idx)] = line.slice(idx + 1);
  }
  return entries;
}

let cachedConfig: ChainConfig | null | undefined;

export function chainConfig(): ChainConfig | null {
  if (cachedConfig !== undefined) return cachedConfig;
  const env = { ...loadEnvChain(), ...process.env } as Record<string, string | undefined>;

  const contractAddress = env.MIDNIGHT_CONTRACT_ADDRESS;
  const network = (env.MIDNIGHT_NETWORK ?? 'undeployed') as GloamNetwork;
  if (!contractAddress || network !== 'undeployed') {
    cachedConfig = null;
    return cachedConfig;
  }

  const indexerWsUri = env.MIDNIGHT_INDEXER_WS_URL ?? 'ws://127.0.0.1:8088/api/v4/graphql/ws';
  cachedConfig = {
    network,
    contractAddress,
    wallet: env.MIDNIGHT_WALLET ?? 'gloam-dev',
    indexerWsUri,
    // Prefer IPv4 loopback: Node may resolve `localhost` to ::1 while the
    // localnet containers bind IPv4 only.
    indexerUri: indexerWsUri.replace(/^ws/, 'http').replace(/\/ws$/, '').replace('localhost', '127.0.0.1'),
    issuerApiUrl: env.NEXT_PUBLIC_ISSUER_API_URL ?? 'http://127.0.0.1:3001',
    secretFile: env.GLOAM_USER_SECRET_FILE ?? join(homedir(), '.midnight', 'gloam-user-secret.hex'),
  };
  return cachedConfig;
}

function attestationStorePath(): string {
  return join(homedir(), '.midnight', 'gloam-dev-attestations.json');
}

function loadStore(): Record<string, StoredAttestation> {
  const path = attestationStorePath();
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, StoredAttestation>;
  } catch {
    return {};
  }
}

function saveStore(store: Record<string, StoredAttestation>): void {
  const path = attestationStorePath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store, null, 2), { mode: 0o600 });
}

function normalizeRef(holderRef: string): string {
  return holderRef.trim().toLowerCase();
}

// Per-holder secret, derived from the machine's base secret + holder ref so the
// demo supports multiple distinct holders. Never leaves this machine.
function holderSecret(config: ChainConfig, holderRef: string): Uint8Array {
  const baseHex = readFileSync(config.secretFile, 'utf8').trim();
  const digest = createHash('sha256').update(`${baseHex}:${normalizeRef(holderRef)}`).digest('hex');
  return hexToBytes32(digest);
}

function storeKey(holderRef: string): string {
  return normalizeRef(holderRef);
}

export async function devAttest(holderRef: string, incomeMinor: bigint): Promise<{ claimKey: string }> {
  const config = chainConfig();
  if (!config) throw new Error('dev-holder disabled: localnet config not found');

  const requestScope = new Uint8Array(randomBytes(32));
  const identity = deriveClaimIdentity(holderSecret(config, holderRef), requestScope);
  const validUntil = createDemoValidUntil();
  const res = await fetch(`${config.issuerApiUrl}/attest`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      incomeMinor: incomeMinor.toString(),
      claimKey: identity.claimKeyHex,
      credentialType: DEMO_CREDENTIAL_TYPE,
      validUntil: validUntil.toString(),
      providerId: DEMO_PROVIDER_ID,
    }),
  });
  if (!res.ok) throw new Error(`issuer API /attest failed: ${res.status} ${await res.text()}`);
  const attestation = attestationResponseSchema.parse(await res.json());
  if (
    attestation.incomeMinor !== incomeMinor.toString()
    || attestation.claimKey !== identity.claimKeyHex
    || attestation.credentialType !== DEMO_CREDENTIAL_TYPE
    || attestation.validUntil !== validUntil.toString()
  ) {
    throw new Error('Issuer API returned attestation metadata that does not match the request.');
  }

  const store = loadStore();
  store[storeKey(holderRef)] = {
    incomeMinor: attestation.incomeMinor,
    requestScope: Array.from(requestScope, (byte) => byte.toString(16).padStart(2, '0')).join(''),
    claimKey: attestation.claimKey,
    credentialType: attestation.credentialType,
    validUntil: attestation.validUntil,
    providerId: attestation.providerId,
    annX: attestation.signature.announcement.x,
    annY: attestation.signature.announcement.y,
    response: attestation.signature.response,
  };
  saveStore(store);
  return { claimKey: identity.claimKeyHex };
}

function contractDir(): string {
  let dir = process.cwd();
  for (let i = 0; i < 4; i += 1) {
    const candidate = join(dir, 'packages', 'contract');
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    dir = dirname(dir);
  }
  throw new Error('packages/contract not found from cwd');
}

export interface DevProveResult {
  claimKey: string;
}

export async function devProve(holderRef: string, thresholdMinor: bigint): Promise<DevProveResult> {
  const config = chainConfig();
  if (!config) throw new Error('dev-holder disabled: localnet config not found');

  const store = loadStore();
  const record = store[storeKey(holderRef)];
  if (!record?.requestScope || !record.claimKey || !record.incomeMinor || !record.validUntil) {
    throw new DevHolderError('NO_ATTESTATION', 'NO_ATTESTATION');
  }

  const secret = holderSecret(config, holderRef);
  const secretHex = Array.from(secret, (b) => b.toString(16).padStart(2, '0')).join('');
  const requestScope = hexToBytes32(record.requestScope);
  const identity = deriveClaimIdentity(secret, requestScope);
  if (identity.claimKeyHex !== record.claimKey) {
    throw new DevHolderError('NO_ATTESTATION', 'Stored request claim does not match this holder.');
  }

  const args = [
    '-y', 'midnight-wallet-cli@latest',
    'contract', 'call',
    '--managed', join('src', 'managed', 'credential'),
    '--wallet', config.wallet,
    '--network', config.network,
    '--address', config.contractAddress,
    '--circuit', 'proveIncomeAtLeast',
    '--args', JSON.stringify({
      requestScope: Array.from(requestScope),
      thresholdMinor: `${thresholdMinor}n`,
    }),
    '--json',
  ];
  // Invoke npx-cli.js through the node binary directly (no shell): with
  // shell:true on Windows, args are concatenated unescaped and the JSON breaks.
  const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  const command = existsSync(npxCli) ? process.execPath : process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const prefix = existsSync(npxCli) ? [npxCli] : [];
  const { output, status } = await runMidnightCli(command, [...prefix, ...args], {
    GLOAM_USER_SECRET_HEX: secretHex,
    GLOAM_ATTESTED_INCOME_MINOR: record.incomeMinor,
    GLOAM_ATTESTATION_CREDENTIAL_TYPE: DEMO_CREDENTIAL_TYPE_CODE.toString(),
    GLOAM_ATTESTATION_VALID_UNTIL: record.validUntil,
    GLOAM_ATTESTATION_PROVIDER_ID: String(record.providerId),
    GLOAM_ATTESTATION_ANN_X: record.annX,
    GLOAM_ATTESTATION_ANN_Y: record.annY,
    GLOAM_ATTESTATION_RESPONSE: record.response,
  });
  if (status !== 0) {
    if (/Income below requested threshold|failed assert/i.test(output)) {
      throw new DevHolderError('BELOW_THRESHOLD', 'BELOW_THRESHOLD', output);
    }
    if (/already issued|already proven|already exists|Claim already/i.test(output)) {
      throw new DevHolderError('PROOF_REPLAY', 'PROOF_REPLAY', output);
    }
    if (/docker|dockerDesktopLinuxEngine|ECONNREFUSED|TLS|indexer|proof server|daemon|connect/i.test(output)) {
      throw new DevHolderError(
        'LOCALNET_PROOF_UNAVAILABLE',
        'Local Midnight services are not ready. Start Docker localnet, indexer, and proof server, then try again.',
        output,
      );
    }
    throw new DevHolderError(
      'LOCALNET_PROOF_FAILED',
      'Localnet proof submission failed. Check localnet services and server logs.',
      output,
    );
  }
  return { claimKey: identity.claimKeyHex };
}

export async function devVerify(claimKeyHex: string): Promise<GloamPublicIncomeClaim | null> {
  const config = chainConfig();
  if (!config) throw new Error('dev-holder disabled: localnet config not found');
  const client = new GloamReadClient({
    indexerUri: config.indexerUri,
    indexerWsUri: config.indexerWsUri,
    network: config.network,
  });
  return client.readClaim(config.contractAddress, claimKeyHex);
}
