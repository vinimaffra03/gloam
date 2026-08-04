import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  createLocalProofCliInvocation,
  createLocalProofProcessEnv,
  preflightProductRequestOnLocalnet,
  resolveMidnightWalletCli,
} from './localnetProductProof';

describe('local proof CLI boundary', () => {
  it('resolves the pinned local package dist entry', () => {
    const packageJson = join('C:', 'repo', 'node_modules', 'midnight-wallet-cli', 'package.json');
    const exists = vi.fn(() => true);

    const resolved = resolveMidnightWalletCli({
      resolvePackage: () => packageJson,
      exists,
    });

    expect(resolved).toBe(join('C:', 'repo', 'node_modules', 'midnight-wallet-cli', 'dist', 'wallet.js'));
    expect(exists).toHaveBeenCalledWith(resolved);
  });

  it('walks from a filtered workspace cwd to the root pinned CLI', () => {
    const walletCli = join('C:', 'repo', 'node_modules', 'midnight-wallet-cli', 'dist', 'wallet.js');
    const resolved = resolveMidnightWalletCli({
      cwd: join('C:', 'repo', 'apps', 'web'),
      exists: (candidate) => candidate === walletCli,
    });

    expect(resolved).toBe(walletCli);
  });

  it('passes only an OS/runtime allowlist plus explicit witness values', () => {
    const env = createLocalProofProcessEnv({
      PATH: 'runtime-path',
      HOME: 'home',
      SystemRoot: 'windows',
      LANG: 'en_US.UTF-8',
      NODE_OPTIONS: '--require=unexpected.js',
      DATABASE_URL: 'private',
      GLOAM_UNRELATED_SECRET: 'private',
      GLOAM_USER_SECRET_HEX: 'stale',
    }, {
      GLOAM_USER_SECRET_HEX: 'fresh',
      GLOAM_ATTESTED_INCOME_MINOR: '850000',
    });

    expect(env).toEqual({
      PATH: 'runtime-path',
      HOME: 'home',
      SystemRoot: 'windows',
      LANG: 'en_US.UTF-8',
      GLOAM_USER_SECRET_HEX: 'fresh',
      GLOAM_ATTESTED_INCOME_MINOR: '850000',
    });
  });

  it('invokes the local JavaScript entry with the current Node executable and no shell command', () => {
    const invocation = createLocalProofCliInvocation(
      'C:\\repo\\node_modules\\midnight-wallet-cli\\dist\\wallet.js',
      ['contract', 'call'],
      { GLOAM_USER_SECRET_HEX: '11'.repeat(32) },
      { PATH: 'runtime-path' },
    );

    expect(invocation).toEqual({
      command: process.execPath,
      args: [
        'C:\\repo\\node_modules\\midnight-wallet-cli\\dist\\wallet.js',
        'contract',
        'call',
      ],
      env: {
        PATH: 'runtime-path',
        GLOAM_USER_SECRET_HEX: '11'.repeat(32),
      },
    });
  });

  it('checks Docker services, TCP endpoints and indexed contract state before private binding', async () => {
    const inspectService = vi.fn(async (_name: string) => ({ running: true, health: 'healthy' }));
    const probeTcp = vi.fn(async () => undefined);
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      data: { contractAction: { state: '00' } },
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(preflightProductRequestOnLocalnet({
      network: 'undeployed',
      contractAddress: '11'.repeat(32),
      wallet: 'gloam-dev',
      indexerUrl: 'http://127.0.0.1:8088/api/v4/graphql',
      nodeUrl: 'ws://127.0.0.1:9944',
      proofServerUrl: 'http://127.0.0.1:6300',
    }, {
      resolveCli: () => 'wallet.js',
      inspectService,
      probeTcp,
      fetcher,
      timeoutMs: 100,
    })).resolves.toBeUndefined();

    expect(inspectService.mock.calls.map(([name]) => name)).toEqual([
      'node',
      'indexer',
      'proof-server',
    ]);
    expect(probeTcp).toHaveBeenCalledTimes(3);
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:8088/api/v4/graphql',
      expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) }),
    );
  });

  it('fails closed with a controlled message when a local service is not healthy', async () => {
    await expect(preflightProductRequestOnLocalnet({
      network: 'undeployed',
      contractAddress: '11'.repeat(32),
      wallet: 'gloam-dev',
      indexerUrl: 'http://127.0.0.1:8088/api/v4/graphql',
      nodeUrl: 'ws://127.0.0.1:9944',
      proofServerUrl: 'http://127.0.0.1:6300',
    }, {
      resolveCli: () => 'wallet.js',
      inspectService: async (name) => ({ running: name !== 'proof-server', health: 'healthy' }),
      probeTcp: vi.fn(),
      fetcher: vi.fn(),
      timeoutMs: 100,
    })).rejects.toMatchObject({ code: 'LOCALNET_PROOF_UNAVAILABLE' });
  });
});
