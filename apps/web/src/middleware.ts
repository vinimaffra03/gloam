import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getPublicSupabaseConfig } from '@/lib/supabase/config';

interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

export async function middleware(request: NextRequest) {
  const config = getPublicSupabaseConfig();
  if (!config) {
    return NextResponse.redirect(new URL('/login?notice=configuration', request.url));
  }

  let response = NextResponse.next({ request });
  let pendingCookies: PendingCookie[] = [];
  let responseHeaders: Record<string, string> = {};

  const applyAuthState = (target: NextResponse) => {
    for (const { name, value, options } of pendingCookies) {
      target.cookies.set(name, value, options);
    }
    for (const [name, value] of Object.entries(responseHeaders)) {
      target.headers.set(name, value);
    }
    return target;
  };

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookieOptions: { sameSite: 'lax' },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        pendingCookies = cookiesToSet;
        responseHeaders = headers;
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = applyAuthState(NextResponse.next({ request }));
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return applyAuthState(NextResponse.redirect(loginUrl));
  }

  return applyAuthState(response);
}

export const config = { matcher: ['/verifier/:path*'] };
