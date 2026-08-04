import { describe, expect, it } from 'vitest';
import { BelowThresholdError, InvalidThresholdError, NoAttestationError, ProofReplayError } from '@gloam/domain';
import { MockCredentialBackend } from './mockBackend';

async function seeded(incomeMajor = 8500n): Promise<MockCredentialBackend> {
  const backend = new MockCredentialBackend();
  backend.setLatency(0);
  await backend.attest('Ana', incomeMajor);
  return backend;
}

describe('MockCredentialBackend Contract V1.1 semantics', () => {
  it('returns the request claim key and reads that exact structured claim', async () => {
    const backend = await seeded();

    const result = await backend.proveAtLeast('Ana', 5000n);

    expect(result.claimKey).toMatch(/^[0-9a-f]{64}$/);
    expect(await backend.getProvenClaim(result.claimKey)).toEqual({
      claimKey: result.claimKey,
      thresholdMajor: 5000n,
      credentialType: 'MONTHLY_INCOME_BRL',
      validUntil: expect.any(BigInt),
      providerId: 1,
    });
    expect(await backend.getProvenClaim('ff'.repeat(32))).toBeNull();
  });

  it('never exposes the attested income through the verifier claim', async () => {
    const backend = await seeded(8500n);
    const { claimKey } = await backend.proveAtLeast('Ana', 5000n);
    const claim = await backend.getProvenClaim(claimKey);

    expect(claim).not.toHaveProperty('incomeMajor');
    expect(claim).not.toHaveProperty('incomeMinor');
    expect(claim?.thresholdMajor).not.toBe(8500n);
  });

  it('rejects when the threshold exceeds the attested income', async () => {
    const backend = await seeded(5000n);
    await expect(backend.proveAtLeast('Ana', 6000n)).rejects.toBeInstanceOf(BelowThresholdError);
  });

  it('rejects a non-positive threshold and a holder without an attestation', async () => {
    const backend = await seeded();
    await expect(backend.proveAtLeast('Ana', 0n)).rejects.toBeInstanceOf(InvalidThresholdError);
    await expect(backend.proveAtLeast('Bia', 1000n)).rejects.toBeInstanceOf(NoAttestationError);
  });

  it('blocks every second proof for the same request claim, even at another threshold', async () => {
    const backend = await seeded();
    await backend.proveAtLeast('Ana', 3000n);

    await expect(backend.proveAtLeast('Ana', 4000n)).rejects.toBeInstanceOf(ProofReplayError);
  });

  it('allows the same holder and threshold after a fresh attestation', async () => {
    const backend = await seeded();
    const first = await backend.proveAtLeast('Ana', 6000n);

    const attestation = await backend.attest('Ana', 8500n);
    const second = await backend.proveAtLeast('Ana', 6000n);

    expect(attestation.claimKey).toBe(second.claimKey);
    expect(second.claimKey).not.toBe(first.claimKey);
    expect((await backend.getProvenClaim(first.claimKey))?.thresholdMajor).toBe(6000n);
    expect((await backend.getProvenClaim(second.claimKey))?.thresholdMajor).toBe(6000n);
  });

  it('stores each request claim independently instead of keeping a global highest threshold', async () => {
    const backend = await seeded();
    const higher = await backend.proveAtLeast('Ana', 7000n);

    await backend.attest('Ana', 8500n);
    const lower = await backend.proveAtLeast('Ana', 3000n);

    expect((await backend.getProvenClaim(higher.claimKey))?.thresholdMajor).toBe(7000n);
    expect((await backend.getProvenClaim(lower.claimKey))?.thresholdMajor).toBe(3000n);
  });

  it('lists holder labels and request claim keys only', async () => {
    const backend = await seeded();
    expect(backend.listAttestedHolders()).toContain('Ana');

    const { claimKey } = await backend.proveAtLeast('Ana', 2000n);
    expect(backend.listProvenClaimKeys()).toContain(claimKey);
  });
});
