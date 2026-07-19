import {
  issueAttestationRequestSchema,
  type AttestationResponse,
  type IssueAttestationRequest,
  type IssuerPublicKeyDTO,
} from '@gloam/domain';
import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/pipes/zod-validation.pipe.js';
import { GetIssuerPublicKeyUseCase } from '../../application/use-cases/get-issuer-public-key.use-case.js';
import { DevIssuerDisabledError } from '../../application/errors.js';
import {
  IssueAttestationUseCase,
  type IssueAttestationInput,
  type IssuedAttestation,
} from '../../application/use-cases/issue-attestation.use-case.js';

export function isDevIssuerEnabled(environment: NodeJS.ProcessEnv): boolean {
  const localRuntime =
    environment.NODE_ENV === 'development' || environment.NODE_ENV === 'test';
  return localRuntime && environment.GLOAM_DEV_ISSUER_ENABLED === 'true';
}

@Controller()
export class CredentialsController {
  constructor(
    @Inject(IssueAttestationUseCase)
    private readonly issueAttestation: IssueAttestationUseCase,
    @Inject(GetIssuerPublicKeyUseCase)
    private readonly getIssuerPublicKey: GetIssuerPublicKeyUseCase,
  ) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('issuer/public-key')
  async publicKey(): Promise<IssuerPublicKeyDTO> {
    const key = await this.getIssuerPublicKey.execute();
    return {
      providerId: key.providerId,
      pk: { x: key.pk.x.toString(), y: key.pk.y.toString() },
    };
  }

  @Post('attest')
  async attest(
    @Body(new ZodValidationPipe(issueAttestationRequestSchema)) body: IssueAttestationRequest,
  ): Promise<AttestationResponse> {
    if (!isDevIssuerEnabled(process.env)) {
      throw new DevIssuerDisabledError();
    }
    const input: IssueAttestationInput = {
      incomeMinor: BigInt(body.incomeMinor),
      claimKey: body.claimKey,
      credentialType: body.credentialType,
      validUntil: BigInt(body.validUntil),
      ...(body.providerId === undefined ? {} : { providerId: body.providerId }),
    };
    const attestation = await this.issueAttestation.execute(input);
    return this.toResponse(attestation);
  }

  private toResponse(attestation: IssuedAttestation): AttestationResponse {
    return {
      providerId: attestation.providerId,
      incomeMinor: attestation.incomeMinor.toString(),
      claimKey: attestation.claimKey,
      credentialType: attestation.credentialType,
      validUntil: attestation.validUntil.toString(),
      signature: {
        announcement: {
          x: attestation.signature.announcement.x.toString(),
          y: attestation.signature.announcement.y.toString(),
        },
        response: attestation.signature.response.toString(),
      },
    };
  }
}
