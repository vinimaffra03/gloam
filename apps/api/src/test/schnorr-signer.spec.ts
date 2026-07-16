import { GloamCredential, hexToBytes32 } from '@gloam/contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SchnorrSignerAdapter } from '../modules/credentials/infrastructure/crypto/schnorr-signer.adapter.js';

const CLAIM_KEY = '33'.repeat(32);
const COMMAND = {
  incomeMinor: 850000n,
  claimKey: CLAIM_KEY,
  credentialTypeCode: 1n,
  validUntil: 2000000000n,
} as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SchnorrSignerAdapter', () => {
  it('asynchronously exposes a Jubjub public key with bigint coordinates', async () => {
    const signer = new SchnorrSignerAdapter();

    const { providerId, pk } = await signer.getPublicKey();

    expect(providerId).toBe(1);
    expect(typeof pk.x).toBe('bigint');
    expect(typeof pk.y).toBe('bigint');
  });

  it('signs the exact request-scoped four-field circuit message', async () => {
    const challenge = vi.spyOn(GloamCredential.pureCircuits, 'schnorrChallenge');
    const signer = new SchnorrSignerAdapter();

    const signed = await signer.sign(COMMAND);

    const holderCommitment = GloamCredential.pureCircuits.claimCommitment(
      hexToBytes32(CLAIM_KEY),
    );
    expect(challenge.mock.calls[0]?.[4]).toEqual([
      850000n,
      holderCommitment,
      1n,
      2000000000n,
    ]);
    expect(signed.providerId).toBe(1);
    expect(typeof signed.signature.announcement.x).toBe('bigint');
    expect(typeof signed.signature.response).toBe('bigint');
  });

  it('uses a fresh nonce per signature', async () => {
    const signer = new SchnorrSignerAdapter();

    const first = await signer.sign(COMMAND);
    const second = await signer.sign(COMMAND);

    expect(first.signature.announcement.x).not.toBe(second.signature.announcement.x);
  });
});
