type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function preflightLocalnetHolder(
  fetcher: Fetcher = fetch.bind(globalThis),
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetcher('/api/product-holder/prove', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Gloam-Localnet-Preflight': '1',
      },
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('The local proof service is unavailable. Check the local development server.');
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'message' in payload
      && typeof payload.message === 'string'
      ? payload.message
      : 'The local proof service is not ready.';
    throw new Error(message);
  }
  if (!payload || typeof payload !== 'object' || !('ok' in payload) || payload.ok !== true) {
    throw new Error('The local proof service returned an invalid preflight response.');
  }
}
