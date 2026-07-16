import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { InvalidAuthTokenError } from '../../application/errors.js';
import type { AuthenticatedUser } from '../../application/ports/auth-token-verifier.port.js';
import type { AuthenticatedRequest } from './supabase-auth.guard.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().authenticatedUser;
    if (!user) throw new InvalidAuthTokenError();
    return user;
  },
);
