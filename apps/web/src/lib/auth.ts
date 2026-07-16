import 'server-only';

import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from './supabase/server';

export interface VerifierSession {
  accessToken: string;
  email: string | null;
  userId: string;
  supabase: NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;
}

export async function requireVerifierSession(): Promise<VerifierSession> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect('/login?notice=configuration');

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims || typeof claims.sub !== 'string') {
    redirect('/login');
  }

  // getSession is used only after getClaims has verified the cookie-backed JWT.
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken) redirect('/login');

  return {
    accessToken,
    email: typeof claims.email === 'string' ? claims.email : null,
    userId: claims.sub,
    supabase,
  };
}
