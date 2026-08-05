import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getPublicSupabaseConfig } from '@/lib/supabase/config';
import { supabaseCookieOptions } from '@/lib/supabase/cookieOptions';

interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

const SECURITY_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
} as const;

function contentSecurityPolicy(nonce: string): string {
  const developmentScriptSource = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  const developmentConnections = process.env.NODE_ENV === 'development' ? ' http: ws:' : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${developmentScriptSource}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' https: wss:${developmentConnections}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function applyBrowserSecurityHeaders(response: NextResponse, csp: string): NextResponse {
  response.headers.set('Content-Security-Policy', csp);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  if (process.env.NODE_ENV === 'production') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const nonce = crypto.randomUUID();
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const nextResponse = () => applyBrowserSecurityHeaders(
    NextResponse.next({ request: { headers: requestHeaders } }),
    csp,
  );
  const secureResponse = (response: NextResponse) => applyBrowserSecurityHeaders(response, csp);

  if (!request.nextUrl.pathname.startsWith('/verifier')) return nextResponse();

  const config = getPublicSupabaseConfig();
  if (!config) {
    return secureResponse(NextResponse.redirect(new URL('/login?notice=configuration', request.url)));
  }

  let response = nextResponse();
  let pendingCookies: PendingCookie[] = [];
  let responseHeaders: Record<string, string> = {};

  const applyAuthState = (target: NextResponse) => {
    for (const { name, value, options } of pendingCookies) {
      target.cookies.set(name, value, options);
    }
    for (const [name, value] of Object.entries(responseHeaders)) {
      target.headers.set(name, value);
    }
    return secureResponse(target);
  };

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookieOptions: supabaseCookieOptions(),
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
        response = applyAuthState(NextResponse.next({ request: { headers: requestHeaders } }));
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

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.svg).*)'] };
