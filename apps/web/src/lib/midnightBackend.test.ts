import { afterEach, describe, expect, it, vi } from 'vitest';
import { BelowThresholdError, NoAttestationError, ProofReplayError } from '@gloam/domain';
import { MidnightCredentialBackend } from './midnightBackend';

const CLAIM_KEY = 'ab'.repeat(32);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('MidnightCredentialBackend Contract V1.1 boundaries', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends centavos without a PIN and converts the exact claim read back to major units', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true, claimKey: CLAIM_KEY }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, claimKey: CLAIM_KEY }))
      .mockResolvedValueOnce(jsonResponse({
        ok: true,
        claim: {
          claimKey: CLAIM_KEY,
          thresholdMinor: '600000',
          credentialType: 'MONTHLY_INCOME_BRL',
          validUntil: '2000000000',
          providerId: 1,
        },
      }));
    vi.stubGlobal('fetch', fetch);
    const backend = new MidnightCredentialBackend();

    await expect(backend.attest('Ana', 8500n)).resolves.toEqual({ claimKey: CLAIM_KEY });
    await expect(backend.proveAtLeast('Ana', 6000n)).resolves.toEqual({ claimKey: CLAIM_KEY });
    await expect(backend.getProvenClaim(CLAIM_KEY)).resolves.toEqual({
      claimKey: CLAIM_KEY,
      thresholdMajor: 6000n,
      credentialType: 'MONTHLY_INCOME_BRL',
      validUntil: 2000000000n,
      providerId: 1,
    });

    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
      holderRef: 'Ana',
      incomeMinor: '850000',
    });
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({
      holderRef: 'Ana',
      thresholdMinor: '600000',
    });
    expect(fetch.mock.calls[2]?.[0]).toBe(`/api/dev-holder/verify?claimKey=${CLAIM_KEY}`);
  });

  it('keeps known proof rejection codes mapped to domain errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      jsonResponse({ error: 'NO_ATTESTATION', code: 'NO_ATTESTATION' }, 409)));

    await expect(new MidnightCredentialBackend().proveAtLeast('Ana', 6000n))
      .rejects.toBeInstanceOf(NoAttestationError);
  });

  it('keeps threshold and request replay failures domain-level', async () => {
    const backend = new MidnightCredentialBackend();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'BELOW_THRESHOLD', code: 'BELOW_THRESHOLD' }, 409))
      .mockResolvedValueOnce(jsonResponse({ error: 'PROOF_REPLAY', code: 'PROOF_REPLAY' }, 409));
    vi.stubGlobal('fetch', fetch);

    await expect(backend.proveAtLeast('Ana', 9000n)).rejects.toBeInstanceOf(BelowThresholdError);
    await expect(backend.proveAtLeast('Ana', 6000n)).rejects.toBeInstanceOf(ProofReplayError);
  });

  it('surfaces localnet timeouts as friendly UI copy instead of raw CLI output', async () => {
    const friendly = 'Localnet proof generation timed out after 60s. Check Docker localnet, indexer, proof server, and wallet CLI health before trying again.';
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
      error: friendly,
      code: 'LOCALNET_PROOF_TIMEOUT',
      raw: 'failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine',
    }, 504)));

    await expect(new MidnightCredentialBackend().proveAtLeast('Ana', 6000n)).rejects.toThrow(friendly);
  });
});
