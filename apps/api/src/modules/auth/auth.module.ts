import { Module } from '@nestjs/common';
import {
  AUTH_TOKEN_VERIFIER,
  type AuthTokenVerifier,
} from './application/ports/auth-token-verifier.port.js';
import { SupabaseAuthTokenVerifierAdapter } from './infrastructure/supabase/supabase-auth-token-verifier.adapter.js';
import { SupabaseAuthGuard } from './presentation/http/supabase-auth.guard.js';

@Module({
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
    SupabaseAuthGuard,
  ],
  exports: [AUTH_TOKEN_VERIFIER, SupabaseAuthGuard],
})
export class AuthModule {}
