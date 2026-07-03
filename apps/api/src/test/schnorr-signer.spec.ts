import { describe, it, expect } from 'vitest';
import { SchnorrSignerAdapter } from '../modules/credentials/infrastructure/crypto/schnorr-signer.adapter.js';

describe('SchnorrSignerAdapter', () => {
  it('exposes a Jubjub public key with bigint coordinates', () => {
    const signer = new SchnorrSignerAdapter();
    const { providerId, pk } = signer.getPublicKey();
    expect(providerId).toBe(1);
    expect(typeof pk.x).toBe('bigint');
    expect(typeof pk.y).toBe('bigint');
  });

  it('signs [income, holderKeyHash] producing bigint signature parts', () => {
    const signer = new SchnorrSignerAdapter();
    const s = signer.sign(5000n, 123456789n);
    expect(s.providerId).toBe(1);
    expect(typeof s.signature.announcement.x).toBe('bigint');
    expect(typeof s.signature.response).toBe('bigint');
    expect(s.signature.response > 0n).toBe(true);
  });

  it('uses a fresh nonce per signature (announcements differ)', () => {
    const signer = new SchnorrSignerAdapter();
    const a = signer.sign(5000n, 1n);
    const b = signer.sign(5000n, 1n);
    expect(a.signature.announcement.x).not.toBe(b.signature.announcement.x);
  });
});
