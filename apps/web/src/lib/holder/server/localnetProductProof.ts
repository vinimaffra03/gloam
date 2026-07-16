import 'server-only';

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deriveClaimIdentity, hexToBytes32 } from '@gloam/contract';
import { credentialTypeToCode, type AttestationResponse, type PublicVerificationRequestDTO } from '@gloam/domain';

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 180_000;
const MAX_OUTPUT_CHARS = 20_000;

export interface LocalnetProductProofConfig {
  network: string;
  contractAddress: string;
  wallet: string;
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
  return {
    network: env.MIDNIGHT_NETWORK?.trim() || 'undeployed',
    contractAddress: env.MIDNIGHT_CONTRACT_ADDRESS?.trim() || '',
    wallet: env.MIDNIGHT_WALLET?.trim() || 'gloam-dev',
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
      env: { ...process.env, ...env },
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
      '-y',
      'midnight-wallet-cli@latest',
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
    const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
    const command = existsSync(npxCli) ? process.execPath : process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const prefix = existsSync(npxCli) ? [npxCli] : [];
    const { output, status } = await runCli(command, [...prefix, ...args], {
      GLOAM_USER_SECRET_HEX: input.userSecretHex,
      GLOAM_ATTESTED_INCOME_MINOR: input.attestation.incomeMinor,
      GLOAM_ATTESTATION_CREDENTIAL_TYPE: String(credentialTypeToCode(input.attestation.credentialType)),
      GLOAM_ATTESTATION_VALID_UNTIL: input.attestation.validUntil,
      GLOAM_ATTESTATION_PROVIDER_ID: String(input.attestation.providerId),
      GLOAM_ATTESTATION_ANN_X: input.attestation.signature.announcement.x,
      GLOAM_ATTESTATION_ANN_Y: input.attestation.signature.announcement.y,
      GLOAM_ATTESTATION_RESPONSE: input.attestation.signature.response,
    }, input.signal);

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
