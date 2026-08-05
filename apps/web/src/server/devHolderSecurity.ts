import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const PINNED_WALLET_CLI_VERSION = '0.4.1';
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

function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function assertDevHolderRequestAllowed(
  request: Request,
  environment: NodeJS.ProcessEnv | Record<string, string | undefined>,
  network: string | undefined,
): void {
  if (environment.NODE_ENV !== 'development') {
    throw new Error('The demo holder route is development-only.');
  }
  if (environment.GLOAM_DEV_HOLDER_ENABLED !== 'true') {
    throw new Error('The demo holder route is disabled.');
  }
  if (network !== 'undeployed') {
    throw new Error('The demo holder route only supports the undeployed localnet.');
  }

  const requestUrl = new URL(request.url);
  const originHeader = request.headers.get('origin');
  if (!isLoopbackHostname(requestUrl.hostname)) {
    throw new Error('The demo holder route requires a loopback same-origin request.');
  }
  if (!originHeader) {
    if (request.headers.get('sec-fetch-site') !== 'same-origin') {
      throw new Error('The demo holder route requires a loopback same-origin request.');
    }
    return;
  }
  let origin: URL;
  try {
    origin = new URL(originHeader);
  } catch {
    throw new Error('The demo holder route received an invalid origin.');
  }
  if (!isLoopbackHostname(origin.hostname) || origin.origin !== requestUrl.origin) {
    throw new Error('The demo holder route requires a loopback same-origin request.');
  }
}

export function createDevHolderProcessEnv(
  witness: Record<string, string>,
  source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const key of CHILD_ENV_KEYS) {
    const value = source[key];
    if (value !== undefined) environment[key] = value;
  }
  return { ...environment, ...witness };
}

function validateWalletPackage(packageJsonPath: string): string | null {
  if (!existsSync(packageJsonPath)) return null;
  const metadata = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version?: unknown };
  if (metadata.version !== PINNED_WALLET_CLI_VERSION) {
    throw new Error(
      `The demo holder requires midnight-wallet-cli ${PINNED_WALLET_CLI_VERSION}; found ${String(metadata.version)}.`,
    );
  }
  const walletCli = join(dirname(packageJsonPath), 'dist', 'wallet.js');
  return existsSync(walletCli) ? walletCli : null;
}

export function resolvePinnedMidnightWalletCli(cwd = process.cwd()): string {
  let directory = cwd;
  for (let depth = 0; depth < 7; depth += 1) {
    const resolved = validateWalletPackage(
      join(directory, 'node_modules', 'midnight-wallet-cli', 'package.json'),
    );
    if (resolved) return resolved;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }

  try {
    const packageJson = createRequire(import.meta.url).resolve('midnight-wallet-cli/package.json');
    const resolved = validateWalletPackage(packageJson);
    if (resolved) return resolved;
  } catch (error) {
    if (error instanceof Error && error.message.includes('requires midnight-wallet-cli')) throw error;
  }
  throw new Error('The pinned midnight-wallet-cli 0.4.1 installation is unavailable. Run pnpm install.');
}
