import { describe, expect, it, vi } from 'vitest';
import { preflightLocalnetHolder } from './holderPreflight';

describe('localnet holder preflight', () => {
  it('uses GET and accepts only the guarded local proof readiness response', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(preflightLocalnetHolder(fetcher)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith('/api/product-holder/prove', expect.objectContaining({
      method: 'GET',
      cache: 'no-store',
    }));
  });

  it('returns the route failure before any private material is needed', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      code: 'LOCALNET_CONFIG_INVALID',
      message: 'The local proof service is not configured.',
    }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(preflightLocalnetHolder(fetcher)).rejects.toThrow(
      'local proof service is not configured',
    );
  });
});
