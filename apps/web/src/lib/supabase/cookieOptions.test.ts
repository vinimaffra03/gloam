import { describe, expect, it } from 'vitest';
import { supabaseCookieOptions } from './cookieOptions';

describe('Supabase auth cookie transport', () => {
  it('sets Secure in production and keeps loopback development usable', () => {
    expect(supabaseCookieOptions('production')).toEqual({ sameSite: 'lax', secure: true });
    expect(supabaseCookieOptions('development')).toEqual({ sameSite: 'lax', secure: false });
  });
});
