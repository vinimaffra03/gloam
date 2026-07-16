import { describe, expect, it, vi } from 'vitest';
import { HolderRequestApiClient } from './HolderRequestApiClient';
import { holderUrlWithoutFragment, readHolderToken } from './holderToken';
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
});

describe('InjectedMidnightWalletConnector', () => {
  it('enumerates every injected entry without preferring mnLace', async () => {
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
    });

    await expect(connector.listWallets()).resolves.toEqual([
      expect.objectContaining({ id: 'mnLace', name: 'First Wallet' }),
      expect.objectContaining({ id: 'second', name: 'Second Wallet' }),
    ]);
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
