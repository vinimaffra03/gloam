import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InvalidAuthTokenError } from '../modules/auth/application/errors.js';
import type { AuthTokenVerifier } from '../modules/auth/application/ports/auth-token-verifier.port.js';
import { SupabaseAuthTokenVerifierAdapter } from '../modules/auth/infrastructure/supabase/supabase-auth-token-verifier.adapter.js';
import { SupabaseAuthGuard } from '../modules/auth/presentation/http/supabase-auth.guard.js';

describe('Supabase authentication', () => {
  it('accepts only verified authenticated user claims', async () => {
    const getClaims = vi.fn(async () => ({
      data: {
        claims: {
          sub: '10000000-0000-4000-8000-000000000001',
          email: 'operator@gloam.local',
          role: 'authenticated',
          aud: 'authenticated',
        },
      },
      error: null,
    }));
    const adapter = new SupabaseAuthTokenVerifierAdapter({ auth: { getClaims } });

    await expect(adapter.verify('signed-jwt')).resolves.toEqual({
      userId: '10000000-0000-4000-8000-000000000001',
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

  it('requires an exact Bearer scheme and stores only the verified actor', async () => {
    const request: { headers: Record<string, string>; authenticatedUser?: unknown } = {
      headers: { authorization: 'Bearer signed-jwt' },
    };
    const verifier: AuthTokenVerifier = {
      verify: vi.fn(async () => ({
        userId: '10000000-0000-4000-8000-000000000001',
        email: null,
      })),
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(new SupabaseAuthGuard(verifier).canActivate(context)).resolves.toBe(true);
    expect(request.authenticatedUser).toEqual({
      userId: '10000000-0000-4000-8000-000000000001',
      email: null,
    });
    expect(verifier.verify).toHaveBeenCalledWith('signed-jwt');

    request.headers.authorization = 'Holder token';
    await expect(new SupabaseAuthGuard(verifier).canActivate(context)).rejects.toThrow(
      InvalidAuthTokenError,
    );
  });
});
