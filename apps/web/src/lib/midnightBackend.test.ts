import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidnightCredentialBackend } from './midnightBackend';
import { BelowThresholdError, NoAttestationError, ProofReplayError } from '@gloam/domain';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('MidnightCredentialBackend error mapping', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps known proof rejection codes mapped to domain errors', async () => {
    const fetch = vi.fn(async () => jsonResponse({ error: 'NO_ATTESTATION', code: 'NO_ATTESTATION' }, 409));
    vi.stubGlobal('fetch', fetch);

    await expect(new MidnightCredentialBackend().proveAtLeast('Ana', 4321, 6000n))
      .rejects.toBeInstanceOf(NoAttestationError);
  });

  it('keeps threshold and replay failures domain-level', async () => {
    const backend = new MidnightCredentialBackend();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'BELOW_THRESHOLD', code: 'BELOW_THRESHOLD' }, 409))
      .mockResolvedValueOnce(jsonResponse({ error: 'PROOF_REPLAY', code: 'PROOF_REPLAY' }, 409));
    vi.stubGlobal('fetch', fetch);

    await expect(backend.proveAtLeast('Ana', 4321, 9000n)).rejects.toBeInstanceOf(BelowThresholdError);
    await expect(backend.proveAtLeast('Ana', 4321, 6000n)).rejects.toBeInstanceOf(ProofReplayError);
  });

  it('surfaces localnet timeouts as friendly UI copy instead of raw CLI output', async () => {
    const friendly = 'Localnet proof generation timed out after 60s. Check Docker localnet, indexer, proof server, and wallet CLI health before trying again.';
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
      error: friendly,
      code: 'LOCALNET_PROOF_TIMEOUT',
      raw: 'failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine',
    }, 504)));

    try {
      await new MidnightCredentialBackend().proveAtLeast('Ana', 4321, 6000n);
      throw new Error('expected proveAtLeast to reject');
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toBe(friendly);
      expect((err as Error).message).not.toContain('dockerDesktopLinuxEngine');
      expect((err as Error).message).not.toContain('npipe');
    }
  });
});
