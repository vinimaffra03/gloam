import { describe, it, expect } from 'vitest';
import { IssueAttestationUseCase } from '../modules/credentials/application/use-cases/issue-attestation.use-case.js';
import { UnknownProviderError } from '../modules/credentials/application/errors.js';
import { InvalidIssuerIdError } from '@gloam/domain';
import type { SignerPort } from '../modules/credentials/application/ports/signer.port.js';

const fakeSigner: SignerPort = {
  getPublicKey: () => ({ providerId: 1, pk: { x: 10n, y: 20n } }),
  sign: (income, holderKeyHash) => ({
    providerId: 1,
    signature: { announcement: { x: income, y: holderKeyHash }, response: 42n },
  }),
};

describe('IssueAttestationUseCase', () => {
  it('returns a signature whose fields are decimal strings', () => {
    const uc = new IssueAttestationUseCase(fakeSigner);
    const r = uc.execute({ income: 5000n, holderKeyHash: 123n });
    expect(r.providerId).toBe(1);
    expect(r.signature.response).toBe('42');
    expect(r.signature.announcement.x).toBe('5000');
  });

  it('rejects a providerId this issuer has no key for (404-mapped)', () => {
    const uc = new IssueAttestationUseCase(fakeSigner);
    expect(() => uc.execute({ income: 5000n, holderKeyHash: 1n, providerId: 2 })).toThrow(UnknownProviderError);
  });

  it('rejects an out-of-range providerId (domain validation)', () => {
    const uc = new IssueAttestationUseCase(fakeSigner);
    expect(() => uc.execute({ income: 5000n, holderKeyHash: 1n, providerId: 70000 })).toThrow(InvalidIssuerIdError);
  });
});
