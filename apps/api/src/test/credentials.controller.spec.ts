import {
  CredentialType,
  attestationResponseSchema,
  issuerPublicKeySchema,
  type IssueAttestationRequest,
} from '@gloam/domain';
import { describe, expect, it, vi } from 'vitest';
import { DevIssuerDisabledError } from '../modules/credentials/application/errors.js';
import type { IssueAttestationUseCase } from '../modules/credentials/application/use-cases/issue-attestation.use-case.js';
import type { GetIssuerPublicKeyUseCase } from '../modules/credentials/application/use-cases/get-issuer-public-key.use-case.js';
import {
  CredentialsController,
  isDevIssuerEnabled,
} from '../modules/credentials/presentation/http/credentials.controller.js';

const CLAIM_KEY = '44'.repeat(32);

describe('CredentialsController', () => {
  it('maps attestation decimal strings into application bigints and back at the edge', async () => {
    const previous = process.env.GLOAM_DEV_ISSUER_ENABLED;
    const previousNodeEnvironment = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    process.env.GLOAM_DEV_ISSUER_ENABLED = 'true';
    const execute = vi.fn(async () => ({
      providerId: 1,
      incomeMinor: 850000n,
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: 2000000000n,
      signature: {
        announcement: { x: 11n, y: 12n },
        response: 13n,
      },
    }));
    const controller = new CredentialsController(
      { execute } as unknown as IssueAttestationUseCase,
      { execute: vi.fn() } as unknown as GetIssuerPublicKeyUseCase,
    );
    const request: IssueAttestationRequest = {
      incomeMinor: '850000',
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: '2000000000',
      providerId: 1,
    };

    const response = await controller.attest(request);
    if (previous === undefined) delete process.env.GLOAM_DEV_ISSUER_ENABLED;
    else process.env.GLOAM_DEV_ISSUER_ENABLED = previous;
    if (previousNodeEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnvironment;

    expect(execute).toHaveBeenCalledWith({
      incomeMinor: 850000n,
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: 2000000000n,
      providerId: 1,
    });
    expect(response).toEqual({
      providerId: 1,
      incomeMinor: '850000',
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: '2000000000',
      signature: {
        announcement: { x: '11', y: '12' },
        response: '13',
      },
    });
    expect(attestationResponseSchema.parse(response)).toEqual(response);
  });

  it('keeps the free-form attestation endpoint disabled by default', async () => {
    const previous = process.env.GLOAM_DEV_ISSUER_ENABLED;
    const previousNodeEnvironment = process.env.NODE_ENV;
    delete process.env.GLOAM_DEV_ISSUER_ENABLED;
    delete process.env.NODE_ENV;
    const controller = new CredentialsController(
      { execute: vi.fn() } as unknown as IssueAttestationUseCase,
      { execute: vi.fn() } as unknown as GetIssuerPublicKeyUseCase,
    );

    await expect(
      controller.attest({
        incomeMinor: '850000',
        claimKey: CLAIM_KEY,
        credentialType: CredentialType.MONTHLY_INCOME_BRL,
        validUntil: '2000000000',
        providerId: 1,
      }),
    ).rejects.toThrow(DevIssuerDisabledError);
    if (previous !== undefined) process.env.GLOAM_DEV_ISSUER_ENABLED = previous;
    if (previousNodeEnvironment !== undefined) process.env.NODE_ENV = previousNodeEnvironment;
  });

  it('fails closed unless both the flag and an explicit local runtime are present', () => {
    expect(isDevIssuerEnabled({ GLOAM_DEV_ISSUER_ENABLED: 'true' })).toBe(false);
    expect(
      isDevIssuerEnabled({
        NODE_ENV: 'production',
        GLOAM_DEV_ISSUER_ENABLED: 'true',
      }),
    ).toBe(false);
    expect(
      isDevIssuerEnabled({
        NODE_ENV: 'development',
        GLOAM_DEV_ISSUER_ENABLED: 'true',
      }),
    ).toBe(true);
    expect(
      isDevIssuerEnabled({
        NODE_ENV: 'test',
        GLOAM_DEV_ISSUER_ENABLED: 'true',
      }),
    ).toBe(true);
  });

  it('maps the public-key query result to decimal strings', async () => {
    const execute = vi.fn(async () => ({ providerId: 1, pk: { x: 10n, y: 20n } }));
    const controller = new CredentialsController(
      { execute: vi.fn() } as unknown as IssueAttestationUseCase,
      { execute } as unknown as GetIssuerPublicKeyUseCase,
    );

    const response = await controller.publicKey();

    expect(response).toEqual({ providerId: 1, pk: { x: '10', y: '20' } });
    expect(issuerPublicKeySchema.parse(response)).toEqual(response);
  });
});
