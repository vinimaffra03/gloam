import {
  apiErrorSchema,
  attestationResponseSchema,
  completeVerificationResponseSchema,
  publicVerificationRequestSchema,
  sandboxAttestationRequestSchema,
  type AttestationResponse,
  type PublicVerificationRequestDTO,
} from '@gloam/domain';
import type { ZodType } from 'zod';
import { assertPublicServiceUrl } from '../runtimeUrl';
import type { CompleteVerificationResponse, HolderRequestApi } from './contracts';

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export class HolderApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'HolderApiError';
  }
}

function defaultBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_GLOAM_API_URL?.trim();
  if (!configured) {
    throw new HolderApiError('The verification service is not configured.', 503, 'API_NOT_CONFIGURED');
  }
  return assertPublicServiceUrl('NEXT_PUBLIC_GLOAM_API_URL', configured);
}

export class HolderRequestApiClient implements HolderRequestApi {
  private readonly baseUrl: string;
  private readonly fetcher: Fetcher;

  constructor(
    private readonly requestId: string,
    private readonly token: string,
    options: { baseUrl?: string; fetcher?: Fetcher } = {},
  ) {
    this.baseUrl = assertPublicServiceUrl(
      'NEXT_PUBLIC_GLOAM_API_URL',
      options.baseUrl ?? defaultBaseUrl(),
    );
    this.fetcher = options.fetcher ?? fetch.bind(globalThis);
  }

  private async request<T>(suffix: string, schema: ZodType<T>, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(
        `${this.baseUrl}/v1/public/verification-requests/${encodeURIComponent(this.requestId)}${suffix}`,
        {
          ...init,
          cache: 'no-store',
          headers: {
            Accept: 'application/json',
            Authorization: `Holder ${this.token}`,
            ...(init.body ? { 'Content-Type': 'application/json' } : {}),
            ...init.headers,
          },
        },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new HolderApiError('The verification service is unavailable.', 503, 'API_UNAVAILABLE');
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(payload);
      throw new HolderApiError(
        parsed.success ? parsed.data.message : 'The request could not be completed.',
        response.status,
        parsed.success ? parsed.data.code : 'API_ERROR',
      );
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new HolderApiError('The verification service returned an invalid response.', 502, 'INVALID_API_RESPONSE');
    }
    return parsed.data;
  }

  getRequest(signal?: AbortSignal): Promise<PublicVerificationRequestDTO> {
    return this.request('', publicVerificationRequestSchema, signal ? { signal } : {});
  }

  issueSandboxAttestation(claimKey: string, signal?: AbortSignal): Promise<AttestationResponse> {
    const body = sandboxAttestationRequestSchema.parse({ claimKey });
    return this.request('/sandbox-attestation', attestationResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  }

  complete(signal?: AbortSignal): Promise<CompleteVerificationResponse> {
    return this.request('/complete', completeVerificationResponseSchema, {
      method: 'POST',
      ...(signal ? { signal } : {}),
    });
  }
}
