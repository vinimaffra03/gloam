import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import {
  issueAttestationRequestSchema,
  type IssueAttestationRequest,
  type AttestationResponse,
  type IssuerPublicKeyDTO,
} from '@gloam/domain';
import { IssueAttestationUseCase } from '../../application/use-cases/issue-attestation.use-case.js';
import { SIGNER_PORT, type SignerPort } from '../../application/ports/signer.port.js';
import { ZodValidationPipe } from '../../../../shared/pipes/zod-validation.pipe.js';

@Controller()
export class CredentialsController {
  constructor(
    private readonly issue: IssueAttestationUseCase,
    @Inject(SIGNER_PORT) private readonly signer: SignerPort,
  ) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  // The issuer's public key, so the contract admin can `registerProvider` it and
  // holders know which key their attestation is signed under.
  @Get('issuer/public-key')
  publicKey(): IssuerPublicKeyDTO {
    const key = this.signer.getPublicKey();
    return { providerId: key.providerId, pk: { x: key.pk.x.toString(), y: key.pk.y.toString() } };
  }

  // Sign an income attestation: msg = [income, holderKeyHash]. Income is never stored.
  @Post('attest')
  attest(
    @Body(new ZodValidationPipe(issueAttestationRequestSchema)) body: IssueAttestationRequest,
  ): AttestationResponse {
    const income = BigInt(body.income);
    const holderKeyHash = BigInt(body.holderKeyHash);
    return body.providerId === undefined
      ? this.issue.execute({ income, holderKeyHash })
      : this.issue.execute({ income, holderKeyHash, providerId: body.providerId });
  }
}
