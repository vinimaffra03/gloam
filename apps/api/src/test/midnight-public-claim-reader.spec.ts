import type { GloamClientConfig, GloamReadClient } from '@gloam/contract';
import { describe, expect, it, vi } from 'vitest';
import { MidnightPublicClaimReaderAdapter } from '../modules/verification/infrastructure/midnight/midnight-public-claim-reader.adapter.js';

const CLAIM_KEY = new Uint8Array(32).fill(0x51);

class TestReader extends MidnightPublicClaimReaderAdapter {
  constructor(
    private readonly environment: NodeJS.ProcessEnv,
    private readonly client: Pick<GloamReadClient, 'readLedger'>,
    private readonly onConfig: (config: GloamClientConfig) => void = () => undefined,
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
}

function env(): NodeJS.ProcessEnv {
  return {
    MIDNIGHT_NETWORK: 'undeployed',
    MIDNIGHT_CONTRACT_ADDRESS: 'contract-address',
    MIDNIGHT_INDEXER_WS_URL: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
  };
}

describe('MidnightPublicClaimReaderAdapter', () => {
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
      claim: null,
    });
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
