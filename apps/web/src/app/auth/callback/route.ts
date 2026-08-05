import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { assertPublicServiceUrl, requirePublicServiceUrl } from '@/lib/runtimeUrl';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const configuredOrigin = process.env.GLOAM_WEB_ORIGIN?.trim();
  const redirectOrigin = process.env.NODE_ENV === 'production'
    ? new URL(requirePublicServiceUrl('GLOAM_WEB_ORIGIN', configuredOrigin)).origin
    : configuredOrigin
      ? new URL(assertPublicServiceUrl('GLOAM_WEB_ORIGIN', configuredOrigin)).origin
      : url.origin;
  const code = url.searchParams.get('code');
  const safeNext = url.searchParams.get('next') ?? '/verifier';
  const destination =
    safeNext === '/verifier' || safeNext.startsWith('/verifier/') ? safeNext : '/verifier';
  const supabase = await createServerSupabaseClient();

  if (!supabase || !code) {
    return NextResponse.redirect(new URL('/login?notice=invalid-link', redirectOrigin), 303);
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL('/login?notice=invalid-link', redirectOrigin), 303);
  }

  const response = NextResponse.redirect(new URL(destination, redirectOrigin), 303);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
