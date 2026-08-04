import { DomainError, type ApiError } from '@gloam/domain';
import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthApplicationError } from '../../modules/auth/application/errors.js';
import {
  DevIssuerDisabledError,
  UnknownProviderError,
} from '../../modules/credentials/application/errors.js';
import { VerificationApplicationError } from '../../modules/verification/application/errors.js';
import { InvalidConfigurationError } from '../errors/invalid-configuration.error.js';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const mapped = this.map(exception);
    response.status(mapped.status).json(mapped.body);
  }

  private map(exception: unknown): { status: number; body: ApiError } {
    if (
      exception instanceof VerificationApplicationError ||
      exception instanceof AuthApplicationError ||
      exception instanceof InvalidConfigurationError
    ) {
      return {
        status: exception.statusCode,
        body: { code: exception.code, message: exception.message },
      };
    }
    if (exception instanceof UnknownProviderError) {
      return {
        status: HttpStatus.NOT_FOUND,
        body: { code: exception.code, message: exception.message },
      };
    }
    if (exception instanceof DevIssuerDisabledError) {
      return {
        status: HttpStatus.NOT_FOUND,
        body: { code: exception.code, message: exception.message },
      };
    }
    if (exception instanceof DomainError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        body: { code: exception.code, message: exception.message },
      };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      if (typeof payload === 'object' && payload !== null) {
        const candidate = payload as { code?: unknown; message?: unknown };
        if (typeof candidate.code === 'string' && typeof candidate.message === 'string') {
          return { status, body: { code: candidate.code, message: candidate.message } };
        }
      }
      return {
        status,
        body: {
          code: status === HttpStatus.BAD_REQUEST ? 'VALIDATION_ERROR' : 'HTTP_ERROR',
          message: status === HttpStatus.BAD_REQUEST ? 'The request is invalid.' : 'Request failed.',
        },
      };
    }
    this.logger.error(
      'Unhandled API exception',
      exception instanceof Error ? exception.stack : undefined,
    );
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    };
  }
}
