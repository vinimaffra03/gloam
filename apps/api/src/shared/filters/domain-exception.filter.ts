import { ExceptionFilter, Catch, ArgumentsHost, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '@gloam/domain';
import { UnknownProviderError } from '../../modules/credentials/application/errors.js';

/** Maps domain/application errors to clean HTTP responses (never leaks stack). */
@Catch(DomainError, UnknownProviderError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError | UnknownProviderError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof UnknownProviderError ? HttpStatus.NOT_FOUND : HttpStatus.BAD_REQUEST;
    res.status(status).json({ error: exception.message, code: exception.code });
  }
}
