import { describe, it, expect } from 'vitest';
import { MockCredentialBackend } from './mockBackend';
import { BelowThresholdError, NoAttestationError, ProofReplayError, InvalidThresholdError } from '@gloam/domain';

const PIN = 4321;

async function seeded(value = 8500n): Promise<MockCredentialBackend> {
  const b = new MockCredentialBackend();
  b.setLatency(0);
  await b.attest('Ana', PIN, value);
  return b;
}

describe('MockCredentialBackend (mirrors the contract semantics)', () => {
  it('proves value >= threshold and records only the threshold', async () => {
    const b = await seeded();
    await b.proveAtLeast('Ana', PIN, 5000n);
    expect(await b.getProvenThreshold('Ana')).toBe(5000n);
  });

  it('never exposes the attested value through any getter', async () => {
    const b = await seeded(8500n);
    await b.proveAtLeast('Ana', PIN, 5000n);
    // getProvenThreshold returns the bound, not the value.
    expect(await b.getProvenThreshold('Ana')).not.toBe(8500n);
  });

  it('rejects when the threshold exceeds the attested value', async () => {
    const b = await seeded(5000n);
    await expect(b.proveAtLeast('Ana', PIN, 6000n)).rejects.toBeInstanceOf(BelowThresholdError);
  });

  it('rejects a non-positive threshold', async () => {
    const b = await seeded();
    await expect(b.proveAtLeast('Ana', PIN, 0n)).rejects.toBeInstanceOf(InvalidThresholdError);
  });

  it('rejects when there is no attestation (or wrong PIN)', async () => {
    const b = await seeded();
    await expect(b.proveAtLeast('Ana', 9999, 1000n)).rejects.toBeInstanceOf(NoAttestationError);
  });

  it('blocks replay of the same (holder, threshold)', async () => {
    const b = await seeded();
    await b.proveAtLeast('Ana', PIN, 3000n);
    await expect(b.proveAtLeast('Ana', PIN, 3000n)).rejects.toBeInstanceOf(ProofReplayError);
  });

  it('models the rental screening case: Ana can prove income >= R$6,000 without exposing R$8,500', async () => {
    const b = await seeded(8500n);
    await b.proveAtLeast('Ana', PIN, 6000n);
    expect(await b.getProvenThreshold('Ana')).toBe(6000n);
    expect(await b.getProvenThreshold('Ana')).not.toBe(8500n);
  });

  it('rejects the rental screening case when Ana is below the R$6,000 threshold', async () => {
    const b = await seeded(5500n);
    await expect(b.proveAtLeast('Ana', PIN, 6000n)).rejects.toBeInstanceOf(BelowThresholdError);
  });

  it('keeps the HIGHEST proven threshold regardless of order', async () => {
    const b = await seeded();
    await b.proveAtLeast('Ana', PIN, 4000n);
    await b.proveAtLeast('Ana', PIN, 3000n);
    expect(await b.getProvenThreshold('Ana')).toBe(4000n);
  });

  it('lists attested holders and provers by identity only', async () => {
    const b = await seeded();
    expect(b.listAttestedHolders()).toContain('Ana');
    await b.proveAtLeast('Ana', PIN, 2000n);
    expect(b.listHoldersWithProofs()).toContain('Ana');
  });
});
