import { describe, expect, it, vi } from 'vitest';
import {
  clearHolderSessionReferences,
  prepareHolderProofSession,
  shouldRetainPreparedProofSession,
} from './proofSession';

describe('holder proof session orchestration', () => {
  it('finishes preflight and loads the adapter before generating or binding private material', async () => {
    const events: string[] = [];
    const secret = new Uint8Array(32).fill(9);
    const proofClient = { prove: vi.fn(), dispose: vi.fn(async () => undefined) };

    const prepared = await prepareHolderProofSession({
      request: { requestScope: 'scope' } as never,
      preflight: async () => {
        events.push('preflight');
        return { kind: 'wallet' };
      },
      loadAdapter: async () => {
        events.push('load-adapter');
        return {
          deriveClaimKey: () => {
            events.push('derive');
            return 'claim-key';
          },
          createClient: () => {
            events.push('create-client');
            return proofClient as never;
          },
        };
      },
      createSecret: () => {
        events.push('secret');
        return secret;
      },
      issueAttestation: async (claimKey) => {
        events.push(`attestation:${claimKey}`);
        return { claimKey } as never;
      },
    });

    expect(events).toEqual([
      'preflight',
      'load-adapter',
      'secret',
      'derive',
      'attestation:claim-key',
      'create-client',
    ]);
    expect(prepared.proofClient).toBe(proofClient);
    expect(prepared.claimKey).toBe('claim-key');
  });

  it('does not generate a secret, load proof code, or request attestation when preflight fails', async () => {
    const createSecret = vi.fn(() => new Uint8Array(32));
    const loadAdapter = vi.fn();
    const issueAttestation = vi.fn();

    await expect(prepareHolderProofSession({
      request: {} as never,
      preflight: async () => { throw new Error('Wallet configuration is incomplete.'); },
      loadAdapter,
      createSecret,
      issueAttestation,
    })).rejects.toThrow('configuration is incomplete');

    expect(createSecret).not.toHaveBeenCalled();
    expect(loadAdapter).not.toHaveBeenCalled();
    expect(issueAttestation).not.toHaveBeenCalled();
  });

  it('zeroes a generated secret when attestation binding fails', async () => {
    const secret = new Uint8Array(32).fill(7);

    await expect(prepareHolderProofSession({
      request: {} as never,
      preflight: async () => ({ kind: 'localnet' }),
      loadAdapter: async () => ({
        deriveClaimKey: () => 'claim-key',
        createClient: vi.fn(),
      }),
      createSecret: () => secret,
      issueAttestation: async () => { throw new Error('Attestation unavailable.'); },
    })).rejects.toThrow('Attestation unavailable');

    expect(Array.from(secret)).toEqual(new Array(32).fill(0));
  });
});

describe('post-bind proof retry', () => {
  it('retains private state only for a recoverable failure after claim binding and before submission', () => {
    expect(shouldRetainPreparedProofSession({
      claimBound: true,
      proofSubmitted: false,
      aborted: false,
      retryable: true,
    })).toBe(true);
    expect(shouldRetainPreparedProofSession({
      claimBound: true,
      proofSubmitted: true,
      aborted: false,
      retryable: true,
    })).toBe(false);
    expect(shouldRetainPreparedProofSession({
      claimBound: true,
      proofSubmitted: false,
      aborted: true,
      retryable: true,
    })).toBe(false);
    expect(shouldRetainPreparedProofSession({
      claimBound: true,
      proofSubmitted: false,
      aborted: false,
      retryable: false,
    })).toBe(false);
  });
});

describe('terminal holder cleanup', () => {
  it('clears token, API, wallet, proof and abort references and disposes proof state', async () => {
    const dispose = vi.fn(async () => undefined);
    const abort = vi.fn();
    const references = {
      token: { current: 'private-token' as string | null },
      api: { current: { complete: vi.fn() } as object | null },
      wallet: { current: { preflight: vi.fn() } as object | null },
      proof: { current: { dispose } as { dispose(): Promise<void> } | null },
      abort: { current: { abort } as { abort(): void } | null },
    };

    await clearHolderSessionReferences(references);

    expect(dispose).toHaveBeenCalledOnce();
    expect(abort).toHaveBeenCalledOnce();
    expect(references).toEqual({
      token: { current: null },
      api: { current: null },
      wallet: { current: null },
      proof: { current: null },
      abort: { current: null },
    });
  });
});
