import 'server-only';

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createConnection } from 'node:net';
import { dirname, join } from 'node:path';
import { deriveClaimIdentity, hexToBytes32 } from '@gloam/contract';
import { credentialTypeToCode, type AttestationResponse, type PublicVerificationRequestDTO } from '@gloam/domain';

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 180_000;
const MAX_OUTPUT_CHARS = 20_000;
const DEFAULT_PREFLIGHT_TIMEOUT_MS = 5_000;
const MAX_PREFLIGHT_TIMEOUT_MS = 15_000;
const CHILD_ENV_KEYS = [
  'PATH',
  'PATHEXT',
  'SYSTEMROOT',
  'SystemRoot',
  'WINDIR',
  'COMSPEC',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'ProgramW6432',
  'LANG',
  'CI',
  'TERM',
  'NO_COLOR',
  'FORCE_COLOR',
  'TZ',
] as const;

export interface LocalnetProductProofConfig {
  network: string;
  contractAddress: string;
  wallet: string;
  nodeUrl: string;
  indexerUrl: string;
  proofServerUrl: string;
}

interface LocalnetServiceStatus {
  running: boolean;
  health: string;
}

interface LocalnetPreflightOptions {
  resolveCli?: () => string;
  inspectService?: (name: string, timeoutMs: number) => Promise<LocalnetServiceStatus>;
  probeTcp?: (url: string, timeoutMs: number, signal?: AbortSignal) => Promise<void>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export class LocalnetProductProofError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LocalnetProductProofError';
  }
}

function parseDotEnv(path: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator > 0) values[line.slice(0, separator)] = line.slice(separator + 1);
  }
  return values;
}

function resolvedEnv(): Record<string, string | undefined> {
  const values: Record<string, string> = {};
  let directory = process.cwd();
  for (let depth = 0; depth < 5; depth += 1) {
    const candidate = join(directory, '.env.local');
    if (existsSync(candidate)) Object.assign(values, parseDotEnv(candidate), values);
    directory = dirname(directory);
  }
  return { ...values, ...process.env };
}

export function localnetProductProofConfig(): LocalnetProductProofConfig {
  const env = resolvedEnv();
  const indexerWsUrl = env.MIDNIGHT_INDEXER_WS_URL?.trim()
    || 'ws://127.0.0.1:8088/api/v4/graphql/ws';
  return {
    network: env.MIDNIGHT_NETWORK?.trim() || 'undeployed',
    contractAddress: env.MIDNIGHT_CONTRACT_ADDRESS?.trim() || '',
    wallet: env.MIDNIGHT_WALLET?.trim() || 'gloam-dev',
    nodeUrl: env.MIDNIGHT_NODE_URL?.trim() || 'ws://127.0.0.1:9944',
    indexerUrl: env.MIDNIGHT_INDEXER_URL?.trim()
      || indexerWsUrl.replace(/^ws/, 'http').replace(/\/ws$/, ''),
    proofServerUrl: env.MIDNIGHT_PROOF_SERVER_URL?.trim() || 'http://127.0.0.1:6300',
  };
}

function contractDirectory(): string {
  let directory = process.cwd();
  for (let depth = 0; depth < 5; depth += 1) {
    const candidate = join(directory, 'packages', 'contract');
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    directory = dirname(directory);
  }
  throw new LocalnetProductProofError('LOCALNET_CONFIG_INVALID', 'The local contract workspace was not found.');
}

export function resolveMidnightWalletCli(options: {
  resolvePackage?: () => string;
  exists?: (path: string) => boolean;
  cwd?: string;
} = {}): string {
  const exists = options.exists ?? existsSync;
  if (options.resolvePackage) {
    const walletCli = join(dirname(options.resolvePackage()), 'dist', 'wallet.js');
    if (exists(walletCli)) return walletCli;
  } else {
    let directory = options.cwd ?? process.cwd();
    for (let depth = 0; depth < 6; depth += 1) {
      const walletCli = join(directory, 'node_modules', 'midnight-wallet-cli', 'dist', 'wallet.js');
      if (exists(walletCli)) return walletCli;
      const parent = dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    try {
      const packageJson = createRequire(import.meta.url).resolve('midnight-wallet-cli/package.json');
      const walletCli = join(dirname(packageJson), 'dist', 'wallet.js');
      if (exists(walletCli)) return walletCli;
    } catch {
      // The workspace search above is the stable path under the Next.js server bundle.
    }
  }
  throw new LocalnetProductProofError(
    'LOCALNET_CLI_MISSING',
    'The pinned Midnight wallet CLI is missing. Run pnpm install from the repository root.',
  );
}

export function createLocalProofProcessEnv(
  source: NodeJS.ProcessEnv | Record<string, string | undefined>,
  witness: Record<string, string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of CHILD_ENV_KEYS) {
    const value = source[key];
    if (value !== undefined) env[key] = value;
  }
  return { ...env, ...witness };
}

export function createLocalProofCliInvocation(
  walletCli: string,
  args: string[],
  witness: Record<string, string>,
  source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): { command: string; args: string[]; env: Record<string, string> } {
  return {
    command: process.execPath,
    args: [walletCli, ...args],
    env: createLocalProofProcessEnv(source, witness),
  };
}

function appendCapped(current: string, value: string): string {
  const next = current + value;
  return next.length > MAX_OUTPUT_CHARS ? next.slice(-MAX_OUTPUT_CHARS) : next;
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
    // The child may have exited between the timeout and cleanup.
  }
}

function preflightTimeoutMs(configured?: number): number {
  const parsed = Number(configured ?? process.env.GLOAM_LOCALNET_PREFLIGHT_TIMEOUT_MS ?? DEFAULT_PREFLIGHT_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.min(parsed, MAX_PREFLIGHT_TIMEOUT_MS)
    : DEFAULT_PREFLIGHT_TIMEOUT_MS;
}

async function inspectDockerService(
  name: string,
  timeout: number,
): Promise<LocalnetServiceStatus> {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stopped = false;
    const child = spawn('docker', ['inspect', '--format', '{{json .State}}', name], {
      env: createLocalProofProcessEnv(process.env, {}) as NodeJS.ProcessEnv,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      stopped = true;
      killProcessTree(child.pid);
      try { child.kill('SIGKILL'); } catch { /* Process tree cleanup may have won. */ }
    }, timeout);
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = appendCapped(stdout, chunk.toString('utf8'));
    });
    child.on('error', () => {
      clearTimeout(timer);
      reject(new Error('docker inspect failed'));
    });
    child.on('close', (status: number | null) => {
      clearTimeout(timer);
      if (stopped || status !== 0) {
        reject(new Error('docker service is unavailable'));
        return;
      }
      try {
        const state = JSON.parse(stdout.trim()) as {
          Running?: unknown;
          Health?: { Status?: unknown };
        };
        resolve({
          running: state.Running === true,
          health: typeof state.Health?.Status === 'string' ? state.Health.Status : 'none',
        });
      } catch {
        reject(new Error('docker service state is invalid'));
      }
    });
  });
}

async function probeTcpEndpoint(
  endpoint: string,
  timeout: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const url = new URL(endpoint);
  const port = Number(url.port || (url.protocol === 'https:' || url.protocol === 'wss:' ? 443 : 80));
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = createConnection({ host: url.hostname, port });
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => finish(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(() => finish(new Error('TCP readiness check timed out')), timeout);
    signal?.addEventListener('abort', onAbort, { once: true });
    socket.once('connect', () => finish());
    socket.once('error', () => finish(new Error('TCP readiness check failed')));
  });
}

async function assertIndexedContractState(
  config: LocalnetProductProofConfig,
  fetcher: typeof fetch,
  timeout: number,
  signal?: AbortSignal,
): Promise<void> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(config.indexerUrl, {
      method: 'POST',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'query GLOAM_LOCAL_CONTRACT_PREFLIGHT($address: HexEncoded!) { contractAction(address: $address) { state } }',
        variables: { address: config.contractAddress },
      }),
      signal: controller.signal,
    });
    const payload: unknown = await response.json().catch(() => null);
    const data = response.ok && payload && typeof payload === 'object' && 'data' in payload
      && payload.data && typeof payload.data === 'object'
      ? payload.data
      : null;
    const action = data && 'contractAction' in data && data.contractAction
      && typeof data.contractAction === 'object'
      ? data.contractAction
      : null;
    if (!action || !('state' in action) || typeof action.state !== 'string' || !action.state) {
      throw new Error('contract state unavailable');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function preflightProductRequestOnLocalnet(
  config: LocalnetProductProofConfig,
  options: LocalnetPreflightOptions = {},
): Promise<void> {
  if (config.network !== 'undeployed') {
    throw new LocalnetProductProofError('LOCALNET_ONLY', 'The local proof adapter only supports undeployed localnet.');
  }
  if (!config.contractAddress) {
    throw new LocalnetProductProofError('LOCALNET_CONFIG_INVALID', 'The local contract address is not configured.');
  }

  const timeout = preflightTimeoutMs(options.timeoutMs);
  try {
    (options.resolveCli ?? resolveMidnightWalletCli)();
    const inspect = options.inspectService ?? inspectDockerService;
    const services = ['node', 'indexer', 'proof-server'] as const;
    const statuses = await Promise.all(services.map(async (name) => ({
      name,
      status: await inspect(name, timeout),
    })));
    if (statuses.some(({ status }) => !status.running || !['healthy', 'none'].includes(status.health))) {
      throw new Error('localnet container unhealthy');
    }

    const probe = options.probeTcp ?? probeTcpEndpoint;
    await Promise.all([
      probe(config.nodeUrl, timeout, options.signal),
      probe(config.indexerUrl, timeout, options.signal),
      probe(config.proofServerUrl, timeout, options.signal),
    ]);
    await assertIndexedContractState(
      config,
      options.fetcher ?? fetch,
      timeout,
      options.signal,
    );
  } catch (error) {
    if (error instanceof LocalnetProductProofError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new LocalnetProductProofError('LOCALNET_PROOF_CANCELLED', 'The local proof readiness check was cancelled.');
    }
    throw new LocalnetProductProofError(
      'LOCALNET_PROOF_UNAVAILABLE',
      'Midnight localnet is not ready. Check Docker, the node, indexer, proof server, and deployed contract.',
    );
  }
}

function timeoutMs(): number {
  const parsed = Number(process.env.GLOAM_PROOF_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.min(parsed, MAX_TIMEOUT_MS)
    : DEFAULT_TIMEOUT_MS;
}

async function runCli(
  command: string,
  args: string[],
  env: Record<string, string>,
  signal?: AbortSignal,
): Promise<{ output: string; status: number | null }> {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let stoppedBy: 'timeout' | 'abort' | null = null;
    const child = spawn(command, args, {
      cwd: contractDirectory(),
      env: env as NodeJS.ProcessEnv,
      windowsHide: true,
    });
    const stop = (reason: 'timeout' | 'abort') => {
      stoppedBy = reason;
      killProcessTree(child.pid);
      try { child.kill('SIGKILL'); } catch { /* Process tree cleanup may have won. */ }
    };
    const timer = setTimeout(() => stop('timeout'), timeoutMs());
    const onAbort = () => stop('abort');
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout?.on('data', (chunk: Buffer) => { stdout = appendCapped(stdout, chunk.toString('utf8')); });
    child.stderr?.on('data', (chunk: Buffer) => { stderr = appendCapped(stderr, chunk.toString('utf8')); });
    child.on('error', (error) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(error);
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      const output = `${stdout}\n${stderr}`.trim();
      if (stoppedBy === 'abort') {
        reject(new LocalnetProductProofError('LOCALNET_PROOF_CANCELLED', 'The local proof was cancelled.'));
        return;
      }
      if (stoppedBy === 'timeout') {
        reject(new LocalnetProductProofError(
          'LOCALNET_PROOF_TIMEOUT',
          'The local proof timed out. Check Docker, the indexer, and the proof server before trying again.',
        ));
        return;
      }
      resolve({ output, status });
    });
  });
}

function assertMetadata(
  request: PublicVerificationRequestDTO,
  attestation: AttestationResponse,
  claimKey: string,
): void {
  if (
    attestation.claimKey !== claimKey
    || attestation.providerId !== request.providerId
    || attestation.validUntil !== request.validUntil
    || attestation.credentialType !== request.credentialType
    || (request.claimKey !== null && request.claimKey !== claimKey)
  ) {
    throw new LocalnetProductProofError(
      'ATTESTATION_MISMATCH',
      'The private attestation does not match this request.',
    );
  }
}

export async function proveProductRequestOnLocalnet(input: {
  config: LocalnetProductProofConfig;
  request: PublicVerificationRequestDTO;
  attestation: AttestationResponse;
  userSecretHex: string;
  signal?: AbortSignal;
}): Promise<{ claimKey: string }> {
  if (input.config.network !== 'undeployed') {
    throw new LocalnetProductProofError('LOCALNET_ONLY', 'The local proof adapter only supports undeployed localnet.');
  }
  if (!input.config.contractAddress) {
    throw new LocalnetProductProofError('LOCALNET_CONFIG_INVALID', 'The local contract address is not configured.');
  }
  const userSecret = hexToBytes32(input.userSecretHex);
  try {
    const requestScope = hexToBytes32(input.request.requestScope);
    const claimKey = deriveClaimIdentity(userSecret, requestScope).claimKeyHex;
    assertMetadata(input.request, input.attestation, claimKey);

    const args = [
      'contract',
      'call',
      '--managed',
      join('src', 'managed', 'credential'),
      '--wallet',
      input.config.wallet,
      '--network',
      input.config.network,
      '--address',
      input.config.contractAddress,
      '--circuit',
      'proveIncomeAtLeast',
      '--args',
      JSON.stringify({
        requestScope: Array.from(requestScope),
        thresholdMinor: `${BigInt(input.request.thresholdMinor)}n`,
      }),
      '--json',
    ];
    const invocation = createLocalProofCliInvocation(resolveMidnightWalletCli(), args, {
      GLOAM_USER_SECRET_HEX: input.userSecretHex,
      GLOAM_ATTESTED_INCOME_MINOR: input.attestation.incomeMinor,
      GLOAM_ATTESTATION_CREDENTIAL_TYPE: String(credentialTypeToCode(input.attestation.credentialType)),
      GLOAM_ATTESTATION_VALID_UNTIL: input.attestation.validUntil,
      GLOAM_ATTESTATION_PROVIDER_ID: String(input.attestation.providerId),
      GLOAM_ATTESTATION_ANN_X: input.attestation.signature.announcement.x,
      GLOAM_ATTESTATION_ANN_Y: input.attestation.signature.announcement.y,
      GLOAM_ATTESTATION_RESPONSE: input.attestation.signature.response,
    });
    const { output, status } = await runCli(
      invocation.command,
      invocation.args,
      invocation.env,
      input.signal,
    );

    if (status !== 0) {
      if (/Income below requested threshold|failed assert/i.test(output)) {
        throw new LocalnetProductProofError('CLAIM_NOT_ACCEPTED', 'The private claim did not satisfy this request.');
      }
      if (/docker|ECONNREFUSED|TLS|indexer|proof server|daemon|connect/i.test(output)) {
        throw new LocalnetProductProofError(
          'LOCALNET_PROOF_UNAVAILABLE',
          'Midnight localnet is not ready. Check Docker, the indexer, and the proof server.',
        );
      }
      throw new LocalnetProductProofError(
        'LOCALNET_PROOF_FAILED',
        'The local proof could not be submitted. Check the localnet services.',
      );
    }

    return { claimKey };
  } finally {
    userSecret.fill(0);
  }
}
