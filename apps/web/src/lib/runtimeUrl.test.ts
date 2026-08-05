import { describe, expect, it } from 'vitest';
import { assertPublicServiceUrl, requirePublicServiceUrl } from './runtimeUrl';

describe('web public service URL boundary', () => {
  it('requires HTTPS in production', () => {
    expect(() => assertPublicServiceUrl('GLOAM_API_URL', 'https://api.gloam.example', 'production')).not.toThrow();
    expect(() => assertPublicServiceUrl('GLOAM_API_URL', 'http://127.0.0.1:3001', 'production')).toThrow('HTTPS');
  });

  it('allows HTTP only for loopback development and test services', () => {
    expect(() => assertPublicServiceUrl('SUPABASE_URL', 'http://localhost:54321', 'development')).not.toThrow();
    expect(() => assertPublicServiceUrl('SUPABASE_URL', 'http://192.168.1.20:54321', 'development')).toThrow('loopback');
  });

  it('fails closed when a required production URL is absent', () => {
    expect(() => requirePublicServiceUrl('GLOAM_WEB_ORIGIN', undefined, 'production')).toThrow('required');
  });
});
