import { describe, expect, it, vi } from 'vitest';
import { HolderRequestApiClient } from './HolderRequestApiClient';
import {
  captureHolderToken,
  consumeBootstrappedHolderToken,
  HOLDER_TOKEN_BOOTSTRAP_SCRIPT,
  holderUrlWithoutFragment,
  readHolderToken,
} from './holderToken';
import { InjectedMidnightWalletConnector } from './InjectedMidnightWalletConnector';
import { LocalnetHolderProofClient } from './LocalnetHolderProofClient';

const REQUEST_ID = '2f72d1f9-fb55-4386-afca-ecc9d438c600';
const TOKEN = 'private-holder-token';
const HEX_32 = '11'.repeat(32);

describe('holder token boundary', () => {
  it('reads only the fragment and creates a replacement URL without it', () => {
    const url = new URL(`https://gloam.local/prove/${REQUEST_ID}?view=compact#token=${TOKEN}`);
    expect(readHolderToken(url.hash)).toBe(TOKEN);
    expect(holderUrlWithoutFragment(url)).toBe(`/prove/${REQUEST_ID}?view=compact`);
    expect(readHolderToken(`?token=${TOKEN}`)).toBeNull();
  });

  it('rejects missing, blank and ambiguous token fragments', () => {
    expect(readHolderToken('')).toBeNull();
    expect(readHolderToken('#token=')).toBeNull();
    expect(readHolderToken('#token=one&token=two')).toBeNull();
  });

  it('captures and scrubs the fragment synchronously through the supplied browser boundary', () => {
    const events: string[] = [];
    const location = {
      get hash() {
        events.push('read hash');
        return `#token=${TOKEN}`;
      },
      pathname: `/prove/${REQUEST_ID}`,
      search: '?view=compact',
    };
    const history = {
      state: { navigation: 1 },
      replaceState(state: unknown, title: string, url?: string | URL | null) {
        events.push(`replace ${String(url)}`);
        expect(state).toEqual({ navigation: 1 });
        expect(title).toBe('');
      },
    };

    expect(captureHolderToken(location, history)).toBe(TOKEN);
    expect(events).toEqual([
      'read hash',
      `replace /prove/${REQUEST_ID}?view=compact`,
    ]);
  });

  it('scrubs the fragment before hydration and exposes the token only once', () => {
    const location = {
      hash: `#token=${TOKEN}`,
      pathname: `/prove/${REQUEST_ID}`,
      search: '?view=compact',
    };
    const history = {
      state: null,
      replaceState: vi.fn(),
    };
    const browser = { location, history };

    Function('window', HOLDER_TOKEN_BOOTSTRAP_SCRIPT)(browser);

    expect(history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      `/prove/${REQUEST_ID}?view=compact`,
    );
    expect(consumeBootstrappedHolderToken(browser)).toBe(TOKEN);
    expect(consumeBootstrappedHolderToken(browser)).toBeUndefined();
  });
});

describe('InjectedMidnightWalletConnector', () => {
  it('enumerates compatible major-4 entries without preferring mnLace', async () => {
    const connector = new InjectedMidnightWalletConnector({
      second: {
        rdns: 'io.second.wallet',
        name: 'Second Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: '4.0.1',
        connect: vi.fn(),
      },
      mnLace: {
        rdns: 'io.first.wallet',
        name: 'First Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: '4.0.1',
        connect: vi.fn(),
      },
      legacy: {
        rdns: 'io.legacy.wallet',
        name: 'Legacy Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: '3.9.9',
        connect: vi.fn(),
      },
      malformed: {
        rdns: 'io.invalid.wallet',
        name: 'Invalid Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: 'latest',
        connect: vi.fn(),
      },
    });

    await expect(connector.listWallets()).resolves.toEqual([
      expect.objectContaining({ id: 'mnLace', name: 'First Wallet' }),
      expect.objectContaining({ id: 'second', name: 'Second Wallet' }),
    ]);
  });

  it('checks wallet services, proving support and contract state during preflight', async () => {
    const events: string[] = [];
    const provingProvider = { prove: vi.fn(), check: vi.fn() };
    const api = {
      getConnectionStatus: vi.fn(async () => {
        events.push('status');
        return { status: 'connected' as const, networkId: 'preprod' };
      }),
      hintUsage: vi.fn(async () => { events.push('hint'); }),
      getConfiguration: vi.fn(async () => {
        events.push('configuration');
        return {
          networkId: 'preprod',
          indexerUri: 'https://indexer.example/graphql',
          indexerWsUri: 'wss://indexer.example/graphql/ws',
          substrateNodeUri: 'wss://node.example',
        };
      }),
      getShieldedAddresses: vi.fn(async () => {
        events.push('keys');
        return {
          shieldedAddress: 'mn_shielded',
          shieldedCoinPublicKey: 'coin-key',
          shieldedEncryptionPublicKey: 'encryption-key',
        };
      }),
      getProvingProvider: vi.fn(async () => {
        events.push('proving-provider');
        return provingProvider;
      }),
    };
    const fetcher = vi.fn(async () => {
      events.push('contract-state');
      return new Response(JSON.stringify({ data: { contractAction: { state: '00' } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const connector = new InjectedMidnightWalletConnector({
      wallet: {
        rdns: 'io.wallet',
        name: 'Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: '4.0.1',
        connect: vi.fn(async () => {
          events.push('connect');
          return api as never;
        }),
      },
    }, {
      networkId: 'preprod',
      contractAddress: HEX_32,
      origin: 'https://gloam.example',
      fetcher,
    });

    const result = await connector.preflight('wallet');

    expect(events).toEqual([
      'connect',
      'status',
      'hint',
      'configuration',
      'keys',
      'proving-provider',
      'contract-state',
    ]);
    expect(result.provingProvider).toBe(provingProvider);
    expect(fetcher).toHaveBeenCalledWith(
      'https://indexer.example/graphql',
      expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) }),
    );
  });

  it('cancels a hanging wallet extension operation through the caller signal', async () => {
    const controller = new AbortController();
    const connector = new InjectedMidnightWalletConnector({
      wallet: {
        rdns: 'io.wallet',
        name: 'Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: '4.0.1',
        connect: vi.fn(() => new Promise<never>(() => undefined)) as never,
      },
    }, {
      networkId: 'preprod',
      contractAddress: HEX_32,
      operationTimeoutMs: 1_000,
    });

    const pending = connector.connect('wallet', controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('bounds a hanging indexer contract-state check and aborts its fetch', async () => {
    let fetchSignal: AbortSignal | undefined;
    const api = {
      getConnectionStatus: vi.fn(async () => ({ status: 'connected' as const, networkId: 'preprod' })),
      hintUsage: vi.fn(async () => undefined),
      getConfiguration: vi.fn(async () => ({
        networkId: 'preprod',
        indexerUri: 'https://indexer.example/graphql',
        indexerWsUri: 'wss://indexer.example/graphql/ws',
        substrateNodeUri: 'wss://node.example',
      })),
      getShieldedAddresses: vi.fn(async () => ({
        shieldedAddress: 'mn_shielded',
        shieldedCoinPublicKey: 'coin-key',
        shieldedEncryptionPublicKey: 'encryption-key',
      })),
      getProvingProvider: vi.fn(async () => ({ prove: vi.fn(), check: vi.fn() })),
    };
    const fetcher = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      fetchSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    });
    const connector = new InjectedMidnightWalletConnector({
      wallet: {
        rdns: 'io.wallet',
        name: 'Wallet',
        icon: 'data:image/png;base64,',
        apiVersion: '4.0.1',
        connect: vi.fn(async () => api as never),
      },
    }, {
      networkId: 'preprod',
      contractAddress: HEX_32,
      origin: 'https://gloam.example',
      fetcher,
      operationTimeoutMs: 20,
    });

    await expect(connector.preflight('wallet')).rejects.toThrow('timed out');
    expect(fetchSignal?.aborted).toBe(true);
  });

  it('fails closed when a selected wallet disappears', async () => {
    const connector = new InjectedMidnightWalletConnector({});
    await expect(connector.connect('missing')).rejects.toThrow('no longer available');
  });
});

describe('HolderRequestApiClient', () => {
  it('sends the holder token only in Authorization and accepts pending completion', async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).not.toContain(TOKEN);
      expect(new Headers(init?.headers).get('Authorization')).toBe(`Holder ${TOKEN}`);
      return new Response(JSON.stringify({ outcome: 'pending', retryAfterMs: 2000 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const client = new HolderRequestApiClient(REQUEST_ID, TOKEN, {
      baseUrl: 'http://127.0.0.1:3001',
      fetcher,
    });

    await expect(client.complete()).resolves.toEqual({ outcome: 'pending', retryAfterMs: 2000 });
    expect(fetcher).toHaveBeenCalledWith(
      `http://127.0.0.1:3001/v1/public/verification-requests/${REQUEST_ID}/complete`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('rejects malformed public responses and never accepts private fields', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      id: REQUEST_ID,
      status: 'pending',
      credentialType: 'MONTHLY_INCOME_BRL',
      thresholdMinor: '600000',
      requestScope: HEX_32,
      providerId: 1,
      validUntil: '1999999999',
      claimKey: null,
      incomeMinor: '850000',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new HolderRequestApiClient(REQUEST_ID, TOKEN, {
      baseUrl: 'http://127.0.0.1:3001',
      fetcher,
    });

    await expect(client.getRequest()).rejects.toThrow('invalid response');
  });
});

describe('private proof cleanup', () => {
  it('zeroes the localnet holder secret and remains safe to dispose twice', async () => {
    const secret = new Uint8Array(32).fill(7);
    const client = new LocalnetHolderProofClient(secret);
    await client.dispose();
    await client.dispose();
    expect(Array.from(secret)).toEqual(new Array(32).fill(0));
  });
});
