export interface AuthSessionLiveness {
  requireActiveSession(userId: string, sessionId: string): Promise<void>;
}

export const AUTH_SESSION_LIVENESS = Symbol('AuthSessionLiveness');
