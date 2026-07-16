import { describe, expect, it, vi } from 'vitest';
import type { SignerPort } from '../modules/credentials/application/ports/signer.port.js';
import { GetIssuerPublicKeyUseCase } from '../modules/credentials/application/use-cases/get-issuer-public-key.use-case.js';

describe('GetIssuerPublicKeyUseCase', () => {
  it('queries the signer and keeps public-key coordinates as bigints', async () => {
    const publicKey = { providerId: 1, pk: { x: 10n, y: 20n } };
    const getPublicKey = vi.fn(async () => publicKey);
    const signer = {
      getPublicKey,
      sign: vi.fn(),
    } as unknown as SignerPort;
    const useCase = new GetIssuerPublicKeyUseCase(signer);

    await expect(useCase.execute()).resolves.toEqual(publicKey);
    expect(getPublicKey).toHaveBeenCalledOnce();
  });
});
