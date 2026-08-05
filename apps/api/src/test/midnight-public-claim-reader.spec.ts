import type { GloamClientConfig, GloamReadClient } from '@gloam/contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidnightPublicClaimReaderAdapter } from '../modules/verification/infrastructure/midnight/midnight-public-claim-reader.adapter.js';

const CLAIM_KEY = new Uint8Array(32).fill(0x51);

class TestReader extends MidnightPublicClaimReaderAdapter {
  constructor(
    private readonly environment: NodeJS.ProcessEnv,
    private readonly client: Pick<GloamReadClient, 'readLedger'>,
    private readonly onConfig: (config: GloamClientConfig) => void = () => undefined,
    private readonly observedAt = new Date('2026-07-19T12:00:00.000Z'),
  ) {
    super();
  }

  protected override getEnvironment(): NodeJS.ProcessEnv {
    return this.environment;
  }

  protected override createClient(config: GloamClientConfig): Pick<GloamReadClient, 'readLedger'> {
    this.onConfig(config);
    return this.client;
  }

  protected override now(): Date {
    return this.observedAt;
  }
}

function env(): NodeJS.ProcessEnv {
  return {
    MIDNIGHT_NETWORK: 'undeployed',
    MIDNIGHT_CONTRACT_ADDRESS: 'contract-address',
    MIDNIGHT_INDEXER_WS_URL: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
  };
}

describe('MidnightPublicClaimReaderAdapter', () => {
  afterEach(() => vi.useRealTimers());

  it('reads one exact claim and independently checks provider registration', async () => {
    const readLedger = vi.fn(async () => ({
      providers: { member: vi.fn((providerId: bigint) => providerId === 1n) },
      provenClaims: {
        member: vi.fn((claimKey: Uint8Array) => Buffer.from(claimKey).equals(Buffer.from(CLAIM_KEY))),
        lookup: vi.fn(() => ({
          thresholdMinor: 600000n,
          credentialType: 1n,
          validUntil: 2_000_000_000n,
          providerId: 1n,
        })),
      },
    }));
    const onConfig = vi.fn();
    const reader = new TestReader(env(), { readLedger } as never, onConfig);

    await expect(reader.readClaim(CLAIM_KEY, 1)).resolves.toEqual({
      providerRegistered: true,
      observedState: {
        network: 'undeployed',
        contractAddress: 'contract-address',
        observedAt: new Date('2026-07-19T12:00:00.000Z'),
      },
      claim: {
        claimKey: CLAIM_KEY,
        thresholdMinor: 600000n,
        credentialType: 1,
        validUntil: 2_000_000_000n,
        providerId: 1,
      },
    });
    expect(readLedger).toHaveBeenCalledWith('contract-address');
    expect(onConfig).toHaveBeenCalledWith({
      network: 'undeployed',
      indexerUri: 'http://127.0.0.1:8088/api/v4/graphql',
      indexerWsUri: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
    });
  });

  it('returns a pending-compatible null claim without inventing provider state', async () => {
    const reader = new TestReader(env(), {
      readLedger: vi.fn(async () => ({
        providers: { member: () => true },
        provenClaims: { member: () => false, lookup: vi.fn() },
      })) as never,
    });
    await expect(reader.readClaim(CLAIM_KEY, 1)).resolves.toEqual({
      providerRegistered: true,
      observedState: {
        network: 'undeployed',
        contractAddress: 'contract-address',
        observedAt: new Date('2026-07-19T12:00:00.000Z'),
      },
      claim: null,
    });
  });

  it('caches the configured client and deduplicates concurrent reads of the same claim', async () => {
    let resolveLedger: ((value: unknown) => void) | undefined;
    const ledger = {
      providers: { member: () => true },
      provenClaims: { member: () => false, lookup: vi.fn() },
    };
    const readLedger = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLedger = resolve;
          }),
      )
      .mockResolvedValue(ledger);
    const onConfig = vi.fn();
    const reader = new TestReader(env(), { readLedger } as never, onConfig);

    const first = reader.readClaim(CLAIM_KEY, 1);
    const second = reader.readClaim(CLAIM_KEY, 1);
    await vi.waitFor(() => expect(readLedger).toHaveBeenCalledOnce());
    resolveLedger?.(ledger);
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    expect(onConfig).toHaveBeenCalledOnce();

    await reader.readClaim(CLAIM_KEY, 1);
    expect(readLedger).toHaveBeenCalledTimes(2);
    expect(onConfig).toHaveBeenCalledOnce();
  });

  it('expires hung work and does not let a late generation poison newer retries', async () => {
    vi.useFakeTimers();
    const availableLedger = {
      providers: { member: () => true },
      provenClaims: { member: () => false, lookup: vi.fn() },
    };
    let resolveFirstRead: ((value: typeof availableLedger) => void) | undefined;
    let resolveSecondRead: ((value: typeof availableLedger) => void) | undefined;
    const readLedger = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstRead = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondRead = resolve;
          }),
      );
    const reader = new TestReader(env(), {
      readLedger: readLedger as never,
    });

    const pending = reader.readClaim(CLAIM_KEY, 1);
    const rejection = expect(pending).rejects.toMatchObject({ code: 'CHAIN_READ_UNAVAILABLE' });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await rejection;

    const retryWhileUnderlyingReadIsPending = reader.readClaim(CLAIM_KEY, 1);
    const retryRejection = expect(retryWhileUnderlyingReadIsPending).rejects.toMatchObject({
      code: 'CHAIN_READ_UNAVAILABLE',
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await retryRejection;
    expect(readLedger).toHaveBeenCalledOnce();

    const replacement = reader.readClaim(CLAIM_KEY, 1);
    expect(readLedger).toHaveBeenCalledTimes(2);

    resolveFirstRead?.(availableLedger);
    await Promise.resolve();
    const deduplicatedWithReplacement = reader.readClaim(CLAIM_KEY, 1);
    expect(readLedger).toHaveBeenCalledTimes(2);

    resolveSecondRead?.(availableLedger);
    await expect(Promise.all([replacement, deduplicatedWithReplacement])).resolves.toHaveLength(2);
  });

  it('fails on missing contract state or server-side configuration', async () => {
    const missingState = new TestReader(env(), { readLedger: vi.fn(async () => null) });
    await expect(missingState.readClaim(CLAIM_KEY, 1)).rejects.toThrow(
      'Midnight contract state is unavailable.',
    );

    const missingConfig = new TestReader({}, { readLedger: vi.fn() });
    await expect(missingConfig.readClaim(CLAIM_KEY, 1)).rejects.toThrow(
      'MIDNIGHT_CONTRACT_ADDRESS is required',
    );
  });
});
