import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function midnightWalletInvocation(args, options = {}) {
  const root = options.root ?? defaultRoot;
  const walletPath = join(root, 'node_modules', 'midnight-wallet-cli', 'dist', 'wallet.js');
  if (!existsSync(walletPath)) {
    throw new Error(
      `Pinned Midnight wallet CLI not found at ${walletPath}. Run \`pnpm install --frozen-lockfile\` from the repository root.`,
    );
  }
  return {
    command: options.execPath ?? process.execPath,
    args: [walletPath, ...args],
  };
}
