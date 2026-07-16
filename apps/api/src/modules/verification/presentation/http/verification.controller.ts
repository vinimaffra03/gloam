import {
  createVerificationRequestRequestSchema,
  type CreateVerificationRequestRequest,
  type CreateVerificationRequestResponse,
  type MeResponse,
  type VerificationRequestDTO,
} from '@gloam/domain';
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../auth/application/ports/auth-token-verifier.port.js';
import { CurrentUser } from '../../../auth/presentation/http/current-user.decorator.js';
import { SupabaseAuthGuard } from '../../../auth/presentation/http/supabase-auth.guard.js';
import { ZodValidationPipe } from '../../../../shared/pipes/zod-validation.pipe.js';
import { VerificationApplicationService } from '../../application/verification-application.service.js';

@Controller('v1')
@UseGuards(SupabaseAuthGuard)
export class VerificationController {
  constructor(
    @Inject(VerificationApplicationService)
    private readonly verification: VerificationApplicationService,
  ) {}

  @Get('me')
  me(@CurrentUser() actor: AuthenticatedUser): Promise<MeResponse> {
    return this.verification.getMe(actor);
  }

  @Post('verification-requests')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createVerificationRequestRequestSchema))
    body: CreateVerificationRequestRequest,
  ): Promise<CreateVerificationRequestResponse> {
    return this.verification.create(actor, body);
  }

  @Get('verification-requests')
  list(@CurrentUser() actor: AuthenticatedUser): Promise<VerificationRequestDTO[]> {
    return this.verification.list(actor);
  }

  @Get('verification-requests/:id')
  get(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) requestId: string,
  ): Promise<VerificationRequestDTO> {
    return this.verification.get(actor, requestId);
  }

  @Post('verification-requests/:id/revoke')
  revoke(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) requestId: string,
  ): Promise<VerificationRequestDTO> {
    return this.verification.revoke(actor, requestId);
  }
}
