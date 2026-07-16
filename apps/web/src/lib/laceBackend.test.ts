import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoAttestationError } from '@gloam/domain';
import { LaceCredentialBackend } from './laceBackend';

const CLAIM_KEY = 'ab'.repeat(32);
const NOW_MS = 2_000_000_000_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  return new Uint8Array(hex.match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16)) ?? []);
}

function issuerResponse(): Response {
  return new Response(JSON.stringify({
    providerId: 1,
    incomeMinor: '850000',
    claimKey: CLAIM_KEY,
    credentialType: 'MONTHLY_INCOME_BRL',
    validUntil: '2000000900',
    signature: {
      announcement: { x: '11', y: '12' },
      response: '13',
    },
  }), { status: 200 });
}

function createStorage() {
  const records = new Map<string, string>();
  return {
    records,
    storage: {
      getItem: vi.fn((key: string) => records.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => { records.set(key, value); }),
      removeItem: vi.fn((key: string) => { records.delete(key); }),
      clear: vi.fn(() => { records.clear(); }),
    },
  };
}

function createChain() {
  return {
    bytesToHex,
    hexToBytes,
    deriveClaim: vi.fn((_secret: Uint8Array, _scope: Uint8Array) => ({
      claimKey: hexToBytes(CLAIM_KEY),
      claimKeyHex: CLAIM_KEY,
      holderCommitment: 99n,
    })),
    openLaceSession: vi.fn(async () => ({ privateStateProvider: {} })),
    proveIncomeAtLeast: vi.fn(async () => ({ txId: 'tx', blockHeight: 1 })),
    readClaim: vi.fn(async () => ({
      thresholdMinor: 600000n,
      credentialType: 1n,
      validUntil: 2000000900n,
      providerId: 1n,
    })),
  };
}

describe('LaceCredentialBackend Contract V1.1 demo guardrails', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS = 'contract-address';
    vi.spyOn(Date, 'now').mockReturnValue(NOW_MS);
    vi.stubGlobal('crypto', {
      getRandomValues<T extends ArrayBufferView>(value: T): T {
        new Uint8Array(value.buffer, value.byteOffset, value.byteLength).fill(7);
        return value;
      },
    });
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('creates one request scope, signs centavos plus V1.1 metadata, and stores no PIN', async () => {
    const { storage, records } = createStorage();
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('fetch', vi.fn(async () => issuerResponse()));
    const chain = createChain();
    const backend = new LaceCredentialBackend(
      async () => chain as unknown as typeof import('./lace/chain'),
    );

    await expect(backend.attest('Ana', 8500n)).resolves.toEqual({ claimKey: CLAIM_KEY });

    const request = JSON.parse(String((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body));
    expect(request).toEqual({
      incomeMinor: '850000',
      claimKey: CLAIM_KEY,
      credentialType: 'MONTHLY_INCOME_BRL',
      validUntil: '2000000900',
      providerId: 1,
    });
    expect(chain.deriveClaim).toHaveBeenCalledWith(expect.any(Uint8Array), new Uint8Array(32).fill(7));
    expect(records.has('gloam:attestation:ana')).toBe(true);
    expect([...records.keys()].some((key) => /pin|#\d/i.test(key))).toBe(false);
  });

  it('submits requestScope and centavos to the contract and returns its claim key', async () => {
    const { storage } = createStorage();
    vi.stubGlobal('window', { localStorage: storage, location: { origin: 'http://localhost:3000' } });
    vi.stubGlobal('fetch', vi.fn(async () => issuerResponse()));
    const chain = createChain();
    const backend = new LaceCredentialBackend(
      async () => chain as unknown as typeof import('./lace/chain'),
    );
    await backend.attest('Ana', 8500n);

    await expect(backend.proveAtLeast('Ana', 6000n)).resolves.toEqual({ claimKey: CLAIM_KEY });

    expect(chain.proveIncomeAtLeast).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        incomeMinor: 850000n,
        credentialType: 1n,
        validUntil: 2000000900n,
      }),
      new Uint8Array(32).fill(7),
      600000n,
    );
  });

  it('reads the exact public claim and converts centavos back for the demo UI', async () => {
    const { storage } = createStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const chain = createChain();
    const backend = new LaceCredentialBackend(
      async () => chain as unknown as typeof import('./lace/chain'),
    );

    await expect(backend.getProvenClaim(CLAIM_KEY)).resolves.toEqual({
      claimKey: CLAIM_KEY,
      thresholdMajor: 6000n,
      credentialType: 'MONTHLY_INCOME_BRL',
      validUntil: 2000000900n,
      providerId: 1,
    });
    expect(chain.readClaim).toHaveBeenCalledWith(expect.objectContaining({ claimKeyHex: CLAIM_KEY }));
  });

  it('rejects proof attempts without a browser-stored attestation', async () => {
    const { storage } = createStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const chain = createChain();
    const backend = new LaceCredentialBackend(
      async () => chain as unknown as typeof import('./lace/chain'),
    );

    await expect(backend.proveAtLeast('Ana Souza', 6000n)).rejects.toBeInstanceOf(NoAttestationError);
  });

  it('accepts progress listeners without forcing chain setup', () => {
    const backend = new LaceCredentialBackend();
    expect(() => backend.setFlowListener(vi.fn())).not.toThrow();
  });
});
