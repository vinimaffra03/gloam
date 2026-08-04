import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { InvalidAuthTokenError } from '../../application/errors.js';
import {
  AUTH_SESSION_LIVENESS,
  type AuthSessionLiveness,
} from '../../application/ports/auth-session-liveness.port.js';
import {
  AUTH_TOKEN_VERIFIER,
  type AuthenticatedUser,
  type AuthTokenVerifier,
} from '../../application/ports/auth-token-verifier.port.js';

export interface AuthenticatedRequest {
  readonly headers: Record<string, string | string[] | undefined>;
  authenticatedUser?: AuthenticatedUser;
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH_TOKEN_VERIFIER) private readonly verifier: AuthTokenVerifier,
    @Inject(AUTH_SESSION_LIVENESS) private readonly sessionLiveness: AuthSessionLiveness,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    if (typeof authorization !== 'string') throw new InvalidAuthTokenError();
    const match = /^Bearer ([^\s]+)$/.exec(authorization);
    if (!match?.[1]) throw new InvalidAuthTokenError();
    const actor = await this.verifier.verify(match[1]);
    await this.sessionLiveness.requireActiveSession(actor.userId, actor.sessionId);
    request.authenticatedUser = actor;
    return true;
  }
}
