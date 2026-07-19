import { Module } from '@nestjs/common';
import { PersistenceModule } from '../persistence/persistence.module.js';
import {
  AUTH_SESSION_LIVENESS,
} from './application/ports/auth-session-liveness.port.js';
import {
  AUTH_TOKEN_VERIFIER,
  type AuthTokenVerifier,
} from './application/ports/auth-token-verifier.port.js';
import { SupabaseAuthTokenVerifierAdapter } from './infrastructure/supabase/supabase-auth-token-verifier.adapter.js';
import { PgSupabaseSessionLivenessAdapter } from './infrastructure/supabase/pg-supabase-session-liveness.adapter.js';
import { SupabaseAuthGuard } from './presentation/http/supabase-auth.guard.js';

@Module({
  imports: [PersistenceModule],
  providers: [
    {
      provide: AUTH_TOKEN_VERIFIER,
      useFactory: (): AuthTokenVerifier =>
        new SupabaseAuthTokenVerifierAdapter({
          url: process.env.SUPABASE_URL,
          publishableKey:
            process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY,
        }),
    },
    PgSupabaseSessionLivenessAdapter,
    {
      provide: AUTH_SESSION_LIVENESS,
      useExisting: PgSupabaseSessionLivenessAdapter,
    },
    SupabaseAuthGuard,
  ],
  exports: [AUTH_TOKEN_VERIFIER, AUTH_SESSION_LIVENESS, SupabaseAuthGuard],
})
export class AuthModule {}
