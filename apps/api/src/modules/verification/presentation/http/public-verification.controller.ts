import {
  completeVerificationRequestSchema,
  sandboxAttestationRequestSchema,
  type AttestationResponse,
  type CompleteVerificationRequest,
  type CompleteVerificationResponse,
  type PublicVerificationRequestDTO,
  type SandboxAttestationRequest,
} from '@gloam/domain';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/pipes/zod-validation.pipe.js';
import { VerificationApplicationService } from '../../application/verification-application.service.js';
import { parseHolderAuthorization } from './holder-authorization.js';

@Controller('v1/public/verification-requests')
export class PublicVerificationController {
  constructor(
    @Inject(VerificationApplicationService)
    private readonly verification: VerificationApplicationService,
  ) {}

  @Get(':id')
  get(
    @Param('id', new ParseUUIDPipe({ version: '4' })) requestId: string,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<PublicVerificationRequestDTO> {
    return this.verification.getPublic(requestId, parseHolderAuthorization(authorization));
  }

  @Post(':id/sandbox-attestation')
  issueSandboxAttestation(
    @Param('id', new ParseUUIDPipe({ version: '4' })) requestId: string,
    @Headers('authorization') authorization: string | undefined,
    @Body(new ZodValidationPipe(sandboxAttestationRequestSchema)) body: SandboxAttestationRequest,
  ): Promise<AttestationResponse> {
    return this.verification.issueSandboxAttestation(
      requestId,
      parseHolderAuthorization(authorization),
      body,
    );
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @Param('id', new ParseUUIDPipe({ version: '4' })) requestId: string,
    @Headers('authorization') authorization: string | undefined,
    @Body(new ZodValidationPipe(completeVerificationRequestSchema)) _body: CompleteVerificationRequest,
  ): Promise<CompleteVerificationResponse> {
    return this.verification.complete(requestId, parseHolderAuthorization(authorization));
  }
}
