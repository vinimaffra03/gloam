import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const webRoot = join(__dirname, '..', '..', '..');
const sourceRoot = join(webRoot, 'src');

function source(relativePath: string): string {
  return readFileSync(join(sourceRoot, relativePath), 'utf8');
}

function allSourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? allSourceFiles(path) : [path];
  });
}

describe('Sprint 2 verifier portal guardrails', () => {
  it('has the complete portal route surface without changing the demo route', () => {
    for (const route of [
      'app/login/page.tsx',
      'app/auth/callback/route.ts',
      'app/verifier/page.tsx',
      'app/verifier/new/page.tsx',
      'app/verifier/[id]/page.tsx',
    ]) {
      expect(existsSync(join(sourceRoot, route)), route).toBe(true);
    }
    expect(source('app/demo/page.tsx')).toContain('<CredentialBackendProvider>');
  });

  it('uses middleware as a refresh and redirect layer, not the only authorization gate', () => {
    const middleware = source('middleware.ts');
    const verifierLayout = source('app/verifier/layout.tsx');
    const actions = source('app/verifier/actions.ts');
    expect(middleware).toContain("'/((?!_next/static|_next/image|favicon.svg).*)'");
    expect(middleware).toContain('getClaims');
    expect(verifierLayout).toContain('requireVerifierSession');
    expect(actions).toContain('requireVerifierSession');
  });

  it('sets nonce-based browser security headers on application responses', () => {
    const middleware = source('middleware.ts');
    expect(middleware).toContain('Content-Security-Policy');
    expect(middleware).toContain("frame-ancestors 'none'");
    expect(middleware).toContain('X-Content-Type-Options');
    expect(middleware).toContain('Referrer-Policy');
    expect(middleware).toContain('x-nonce');
    expect(middleware).toContain('Strict-Transport-Security');
    expect(middleware).toContain("process.env.NODE_ENV === 'production'");
  });

  it('keeps the login response generic and prevents automatic signup', () => {
    const login = source('features/portal/LoginForm.tsx');
    expect(login).toContain('signInWithOtp');
    expect(login).toContain('shouldCreateUser: false');
    expect(login).toContain("'/auth/callback'");
    expect(login).toContain('If this email is invited');
    expect(login).not.toMatch(/user not found|not invited/i);
  });

  it('exchanges the PKCE code and only redirects into the verifier portal', () => {
    const callback = source('app/auth/callback/route.ts');
    expect(callback).toContain('exchangeCodeForSession');
    expect(callback).toContain("safeNext.startsWith('/verifier/')");
    expect(callback).toContain('GLOAM_WEB_ORIGIN');
    expect(callback).toContain('redirectOrigin');
    expect(callback).not.toContain('redirect(next)');
  });

  it('keeps Nest communication server-only and forwards a validated bearer token', () => {
    const api = source('lib/verificationApi.ts');
    const auth = source('lib/auth.ts');
    expect(api).toContain("import 'server-only'");
    expect(api).toContain('Authorization: `Bearer ${this.accessToken}`');
    expect(api).toContain('GLOAM_API_URL');
    expect(auth.indexOf('getClaims()')).toBeLessThan(auth.indexOf('getSession()'));
    expect(api).not.toContain('.from(');
    expect(api).not.toMatch(/@nestjs|apps\/api|@gloam\/api/);
  });

  it('never accesses Supabase tables from the web source tree', () => {
    const files = allSourceFiles(sourceRoot).filter((file) => !file.endsWith('.test.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/supabase\s*\.\s*from\s*\(/i);
    }
  });

  it('shows operational privacy, lifecycle copy and a one-time holder handoff', () => {
    const dashboard = source('app/verifier/page.tsx');
    const detail = source('app/verifier/[id]/page.tsx');
    const create = source('app/verifier/new/page.tsx');
    const createForm = source('features/portal/CreateRequestForm.tsx');
    const revokeForm = source('features/portal/RevokeRequestForm.tsx');
    expect(dashboard).toContain('Latest 50 requests');
    expect(dashboard).toContain('Status filters');
    expect(createForm).not.toContain('Valid for 7 days');
    expect(createForm).toContain('validUntil');
    expect(create).not.toMatch(/applicant|renter income|holder income/i);
    expect(detail).toContain('REDACTED');
    expect(detail).toContain('NOT COLLECTED');
    expect(revokeForm).toContain('Revoke request');
    expect(createForm).toContain('holderUrl');
    expect(createForm).toContain('Copy holder link');
    expect(createForm).toContain('cannot be recovered');
    expect(createForm).not.toMatch(/localStorage|sessionStorage|cookie|redirect\(/i);
    expect(detail).toContain('Verified at');
    expect(detail).toContain('Claim key');
  });

  it('provides accessible loading, errors, confirmations and live action status', () => {
    const createForm = source('features/portal/CreateRequestForm.tsx');
    const revokeForm = source('features/portal/RevokeRequestForm.tsx');
    const error = source('app/verifier/error.tsx');
    expect(createForm).toContain('aria-live="polite"');
    expect(createForm).toContain('aria-describedby');
    expect(revokeForm).toContain('<dialog');
    expect(revokeForm).toContain('aria-labelledby');
    expect(error).toContain('role="alert"');
  });
});
