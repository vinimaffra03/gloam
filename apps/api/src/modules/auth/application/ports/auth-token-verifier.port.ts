export interface AuthenticatedUser {
  readonly userId: string;
  readonly sessionId: string;
  readonly email: string | null;
}

export interface AuthTokenVerifier {
  verify(token: string): Promise<AuthenticatedUser>;
}

export const AUTH_TOKEN_VERIFIER = Symbol('AuthTokenVerifier');
