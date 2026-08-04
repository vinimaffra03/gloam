import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InvalidAuthTokenError } from '../modules/auth/application/errors.js';
import type { AuthSessionLiveness } from '../modules/auth/application/ports/auth-session-liveness.port.js';
import type { AuthTokenVerifier } from '../modules/auth/application/ports/auth-token-verifier.port.js';
import { PgSupabaseSessionLivenessAdapter } from '../modules/auth/infrastructure/supabase/pg-supabase-session-liveness.adapter.js';
import { SupabaseAuthTokenVerifierAdapter } from '../modules/auth/infrastructure/supabase/supabase-auth-token-verifier.adapter.js';
import { SupabaseAuthGuard } from '../modules/auth/presentation/http/supabase-auth.guard.js';
import type { PgDatabaseService } from '../modules/persistence/infrastructure/drizzle/pg-database.service.js';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const SESSION_ID = '20000000-0000-4000-8000-000000000002';

describe('Supabase authentication', () => {
  it('accepts only verified authenticated user claims', async () => {
    const getClaims = vi.fn(async () => ({
      data: {
        claims: {
          sub: USER_ID,
          session_id: SESSION_ID,
          email: 'operator@gloam.local',
          role: 'authenticated',
          aud: 'authenticated',
        },
      },
      error: null,
    }));
    const adapter = new SupabaseAuthTokenVerifierAdapter({ auth: { getClaims } });

    await expect(adapter.verify('signed-jwt')).resolves.toEqual({
      userId: USER_ID,
      sessionId: SESSION_ID,
      email: 'operator@gloam.local',
    });
    expect(getClaims).toHaveBeenCalledWith('signed-jwt');
  });

  it('rejects malformed, anonymous, or failed claims', async () => {
    const adapter = new SupabaseAuthTokenVerifierAdapter({
      auth: {
        getClaims: vi.fn(async () => ({
          data: { claims: { sub: 'user', role: 'anon', aud: 'authenticated' } },
          error: null,
        })),
      },
    });
    await expect(adapter.verify('bad')).rejects.toThrow(InvalidAuthTokenError);
  });

  it('rejects a token with a missing or malformed session_id claim', async () => {
    for (const sessionId of [undefined, 'not-a-uuid']) {
      const adapter = new SupabaseAuthTokenVerifierAdapter({
        auth: {
          getClaims: vi.fn(async () => ({
            data: {
              claims: {
                sub: USER_ID,
                session_id: sessionId,
                role: 'authenticated',
                aud: 'authenticated',
              },
            },
            error: null,
          })),
        },
      });

      await expect(adapter.verify('signed-jwt')).rejects.toThrow(InvalidAuthTokenError);
    }
  });

  it('accepts only a live auth.sessions row for the exact user and session', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ active: 1 }] })
      .mockResolvedValueOnce({ rows: [] });
    const database = { db: { execute } } as unknown as PgDatabaseService;
    const liveness = new PgSupabaseSessionLivenessAdapter(database);

    await expect(liveness.requireActiveSession(USER_ID, SESSION_ID)).resolves.toBeUndefined();
    await expect(liveness.requireActiveSession(USER_ID, SESSION_ID)).rejects.toThrow(
      InvalidAuthTokenError,
    );
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('requires an exact Bearer scheme and stores only the verified actor', async () => {
    const request: { headers: Record<string, string>; authenticatedUser?: unknown } = {
      headers: { authorization: 'Bearer signed-jwt' },
    };
    const verifier: AuthTokenVerifier = {
      verify: vi.fn(async () => ({
        userId: USER_ID,
        sessionId: SESSION_ID,
        email: null,
      })),
    };
    const sessionLiveness: AuthSessionLiveness = {
      requireActiveSession: vi.fn(async () => undefined),
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(
      new SupabaseAuthGuard(verifier, sessionLiveness).canActivate(context),
    ).resolves.toBe(true);
    expect(request.authenticatedUser).toEqual({
      userId: USER_ID,
      sessionId: SESSION_ID,
      email: null,
    });
    expect(verifier.verify).toHaveBeenCalledWith('signed-jwt');
    expect(sessionLiveness.requireActiveSession).toHaveBeenCalledWith(USER_ID, SESSION_ID);

    request.headers.authorization = 'Holder token';
    await expect(
      new SupabaseAuthGuard(verifier, sessionLiveness).canActivate(context),
    ).rejects.toThrow(InvalidAuthTokenError);
  });
});
