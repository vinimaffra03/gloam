import { CredentialType, InvalidIssuerIdError } from '@gloam/domain';
import { describe, expect, it, vi } from 'vitest';
import { UnknownProviderError } from '../modules/credentials/application/errors.js';
import type {
  SignAttestationCommand,
  SignedAttestation,
  SignerPort,
} from '../modules/credentials/application/ports/signer.port.js';
import { IssueAttestationUseCase } from '../modules/credentials/application/use-cases/issue-attestation.use-case.js';

const CLAIM_KEY = '22'.repeat(32);

function createFakeSigner(): {
  signer: SignerPort;
  sign: ReturnType<typeof vi.fn>;
} {
  const sign = vi.fn(
    async (command: SignAttestationCommand): Promise<SignedAttestation> => ({
      providerId: 1,
      signature: {
        announcement: { x: command.incomeMinor, y: command.validUntil },
        response: 42n,
      },
    }),
  );

  return {
    signer: {
      getPublicKey: async () => ({ providerId: 1, pk: { x: 10n, y: 20n } }),
      sign,
    },
    sign,
  };
}

describe('IssueAttestationUseCase', () => {
  it('keeps bigint fields native and sends the signer a request-scoped command', async () => {
    const { signer, sign } = createFakeSigner();
    const useCase = new IssueAttestationUseCase(signer);

    const result = await useCase.execute({
      incomeMinor: 850000n,
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: 2000000000n,
    });

    expect(sign).toHaveBeenCalledWith({
      incomeMinor: 850000n,
      claimKey: CLAIM_KEY,
      credentialTypeCode: 1n,
      validUntil: 2000000000n,
    });
    expect(result).toEqual({
      providerId: 1,
      incomeMinor: 850000n,
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: 2000000000n,
      signature: {
        announcement: { x: 850000n, y: 2000000000n },
        response: 42n,
      },
    });
  });

  it('rejects a providerId this issuer has no key for before signing', async () => {
    const { signer, sign } = createFakeSigner();
    const useCase = new IssueAttestationUseCase(signer);

    await expect(
      useCase.execute({
        incomeMinor: 850000n,
        claimKey: CLAIM_KEY,
        credentialType: CredentialType.MONTHLY_INCOME_BRL,
        validUntil: 2000000000n,
        providerId: 2,
      }),
    ).rejects.toThrow(UnknownProviderError);
    expect(sign).not.toHaveBeenCalled();
  });

  it('rejects an out-of-range providerId through domain validation', async () => {
    const { signer, sign } = createFakeSigner();
    const useCase = new IssueAttestationUseCase(signer);

    await expect(
      useCase.execute({
        incomeMinor: 850000n,
        claimKey: CLAIM_KEY,
        credentialType: CredentialType.MONTHLY_INCOME_BRL,
        validUntil: 2000000000n,
        providerId: 70000,
      }),
    ).rejects.toThrow(InvalidIssuerIdError);
    expect(sign).not.toHaveBeenCalled();
  });
});
