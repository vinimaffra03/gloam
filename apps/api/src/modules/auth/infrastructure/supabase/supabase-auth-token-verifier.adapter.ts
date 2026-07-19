import { createClient } from '@supabase/supabase-js';
import { AuthConfigurationError, InvalidAuthTokenError } from '../../application/errors.js';
import type {
  AuthenticatedUser,
  AuthTokenVerifier,
} from '../../application/ports/auth-token-verifier.port.js';

interface ClaimsResult {
  readonly data: { readonly claims?: Record<string, unknown> } | null;
  readonly error: unknown;
}

export interface SupabaseClaimsClient {
  readonly auth: {
    getClaims(jwt?: string): Promise<ClaimsResult>;
  };
}

interface SupabaseAuthConfig {
  readonly url: string | undefined;
  readonly publishableKey: string | undefined;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class SupabaseAuthTokenVerifierAdapter implements AuthTokenVerifier {
  private client: SupabaseClaimsClient | undefined;

  constructor(private readonly source: SupabaseClaimsClient | SupabaseAuthConfig) {
    if ('auth' in source) this.client = source;
  }

  async verify(token: string): Promise<AuthenticatedUser> {
    if (!token) throw new InvalidAuthTokenError();

    const client = this.getClient();
    let result: ClaimsResult;
    try {
      result = await client.auth.getClaims(token);
    } catch {
      throw new InvalidAuthTokenError();
    }

    const claims = result.data?.claims;
    const audience = claims?.aud;
    const authenticatedAudience =
      audience === 'authenticated' ||
      (Array.isArray(audience) && audience.includes('authenticated'));
    if (
      result.error ||
      !claims ||
      typeof claims.sub !== 'string' ||
      !UUID_PATTERN.test(claims.sub) ||
      typeof claims.session_id !== 'string' ||
      !UUID_PATTERN.test(claims.session_id) ||
      claims.role !== 'authenticated' ||
      !authenticatedAudience
    ) {
      throw new InvalidAuthTokenError();
    }

    return {
      userId: claims.sub,
      sessionId: claims.session_id,
      email: typeof claims.email === 'string' ? claims.email : null,
    };
  }

  private getClient(): SupabaseClaimsClient {
    if (this.client) return this.client;
    const config = this.source as SupabaseAuthConfig;
    if (!config.url || !config.publishableKey) throw new AuthConfigurationError();
    this.client = createClient(config.url, config.publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }) as unknown as SupabaseClaimsClient;
    return this.client;
  }
}
