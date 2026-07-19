import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const proofMocks = vi.hoisted(() => ({
  localnetProductProofConfig: vi.fn(),
  preflightProductRequestOnLocalnet: vi.fn(),
  proveProductRequestOnLocalnet: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/holder/server/localnetProductProof', () => ({
  LocalnetProductProofError: class LocalnetProductProofError extends Error {
    constructor(readonly code: string, message: string) {
      super(message);
    }
  },
  ...proofMocks,
}));

import { GET, POST } from './route';

const HEX_32 = '11'.repeat(32);
const REQUEST_BODY = {
  request: {
    id: '2f72d1f9-fb55-4386-afca-ecc9d438c600',
    status: 'pending',
    credentialType: 'MONTHLY_INCOME_BRL',
    thresholdMinor: '600000',
    requestScope: HEX_32,
    providerId: 1,
    validUntil: '1999999999',
    claimKey: null,
  },
  attestation: {
    providerId: 1,
    incomeMinor: '850000',
    claimKey: HEX_32,
    credentialType: 'MONTHLY_INCOME_BRL',
    validUntil: '1999999999',
    signature: { announcement: { x: '1', y: '2' }, response: '3' },
  },
  userSecretHex: HEX_32,
};

function routeRequest(method: 'GET' | 'POST', origin = 'http://127.0.0.1:3000'): Request {
  return new Request('http://127.0.0.1:3000/api/product-holder/prove', {
    method,
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
    },
    ...(method === 'POST' ? { body: JSON.stringify(REQUEST_BODY) } : {}),
  });
}

describe('local product proof route', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('GLOAM_LOCALNET_HOLDER_ENABLED', 'true');
    vi.stubEnv('GLOAM_WEB_ORIGIN', 'http://127.0.0.1:3000');
    proofMocks.localnetProductProofConfig.mockReturnValue({
      network: 'undeployed',
      contractAddress: 'contract-address',
      wallet: 'gloam-dev',
    });
    proofMocks.preflightProductRequestOnLocalnet.mockResolvedValue(undefined);
    proofMocks.proveProductRequestOnLocalnet.mockResolvedValue({ claimKey: HEX_32 });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('preflights through GET only when development, flag and undeployed guards pass', async () => {
    const response = await GET(routeRequest('GET'));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(proofMocks.preflightProductRequestOnLocalnet).toHaveBeenCalledOnce();

    vi.stubEnv('GLOAM_LOCALNET_HOLDER_ENABLED', 'false');
    const disabled = await GET(routeRequest('GET'));
    expect(disabled.status).toBe(404);
  });

  it('accepts the browser same-origin GET preflight without trusting forwarded headers', async () => {
    const response = await GET(new Request('http://127.0.0.1:3000/api/product-holder/prove', {
      headers: {
        Host: '127.0.0.1:3000',
        'Sec-Fetch-Site': 'same-origin',
        'X-Gloam-Localnet-Preflight': '1',
        'X-Forwarded-Host': 'attacker.example',
        'X-Forwarded-Proto': 'https',
      },
    }));

    expect(response.status).toBe(200);
    expect(proofMocks.preflightProductRequestOnLocalnet).toHaveBeenCalledOnce();
  });

  it('rejects cross-origin proof requests before parsing or proving', async () => {
    const response = await POST(routeRequest('POST', 'https://attacker.example'));
    expect(response.status).toBe(403);
    expect(proofMocks.proveProductRequestOnLocalnet).not.toHaveBeenCalled();
  });

  it('rejects missing origins and never trusts forwarded host headers', async () => {
    const missingOrigin = await POST(new Request('http://127.0.0.1:3000/api/product-holder/prove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(REQUEST_BODY),
    }));
    expect(missingOrigin.status).toBe(403);

    const response = await POST(new Request('http://localhost:3000/api/product-holder/prove', {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:3000',
        Host: 'localhost:3000',
        'X-Forwarded-Host': '127.0.0.1:3000',
        'X-Forwarded-Proto': 'http',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(REQUEST_BODY),
    }));

    expect(response.status).toBe(403);
    expect(proofMocks.proveProductRequestOnLocalnet).not.toHaveBeenCalled();
  });

  it('requires a configured loopback origin for local holder mode', async () => {
    vi.stubEnv('GLOAM_WEB_ORIGIN', 'https://gloam.example');

    const response = await POST(routeRequest('POST', 'https://gloam.example'));

    expect(response.status).toBe(404);
    expect(proofMocks.proveProductRequestOnLocalnet).not.toHaveBeenCalled();
  });

  it('allows only one expensive local proof at a time', async () => {
    let release!: (value: { claimKey: string }) => void;
    proofMocks.proveProductRequestOnLocalnet.mockImplementationOnce(() => new Promise((resolve) => {
      release = resolve;
    }));

    const first = POST(routeRequest('POST'));
    await vi.waitFor(() => expect(proofMocks.proveProductRequestOnLocalnet).toHaveBeenCalledOnce());
    const second = await POST(routeRequest('POST'));

    expect(second.status).toBe(429);
    release({ claimKey: HEX_32 });
    expect((await first).status).toBe(200);

    const third = await POST(routeRequest('POST'));
    expect(third.status).toBe(200);
    expect(proofMocks.proveProductRequestOnLocalnet).toHaveBeenCalledTimes(2);
  });
});
