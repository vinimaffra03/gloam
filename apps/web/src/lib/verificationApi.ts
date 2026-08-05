import 'server-only';

import {
  apiErrorSchema,
  createVerificationRequestResponseSchema,
  meResponseSchema,
  verificationRequestSchema,
  type CreateVerificationRequestResponse,
  type MeResponse,
  type VerificationRequestDTO,
} from '@gloam/domain';
import type { ZodType } from 'zod';
import { requireVerifierSession } from './auth';
import { assertPublicServiceUrl } from './runtimeUrl';

export class VerificationApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'VerificationApiError';
  }
}

function apiBaseUrl(): string {
  const value = process.env.GLOAM_API_URL?.trim();
  if (!value) {
    throw new VerificationApiError('The verifier API is not configured.', 503, 'API_NOT_CONFIGURED');
  }
  return assertPublicServiceUrl('GLOAM_API_URL', value);
}

export class VerificationApiClient {
  constructor(private readonly accessToken: string) {}

  private async request<T>(path: string, schema: ZodType<T>, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${apiBaseUrl()}${path}`, {
        ...init,
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...init?.headers,
        },
      });
    } catch {
      throw new VerificationApiError('The verifier API is unavailable.', 503, 'API_UNAVAILABLE');
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const parsedError = apiErrorSchema.safeParse(payload);
      throw new VerificationApiError(
        parsedError.success ? parsedError.data.message : 'The request could not be completed.',
        response.status,
        parsedError.success ? parsedError.data.code : 'API_ERROR',
      );
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new VerificationApiError('The verifier API returned an invalid response.', 502, 'INVALID_API_RESPONSE');
    }
    return parsed.data;
  }

  getMe(): Promise<MeResponse> {
    return this.request('/v1/me', meResponseSchema);
  }

  listRequests(): Promise<VerificationRequestDTO[]> {
    return this.request('/v1/verification-requests', verificationRequestSchema.array());
  }

  getRequest(id: string): Promise<VerificationRequestDTO> {
    return this.request(`/v1/verification-requests/${encodeURIComponent(id)}`, verificationRequestSchema);
  }

  createRequest(thresholdMinor: string): Promise<CreateVerificationRequestResponse> {
    return this.request('/v1/verification-requests', createVerificationRequestResponseSchema, {
      method: 'POST',
      body: JSON.stringify({ thresholdMinor }),
    });
  }

  revokeRequest(id: string): Promise<VerificationRequestDTO> {
    return this.request(
      `/v1/verification-requests/${encodeURIComponent(id)}/revoke`,
      verificationRequestSchema,
      { method: 'POST' },
    );
  }
}

export async function createAuthenticatedVerificationApiClient(): Promise<VerificationApiClient> {
  const { accessToken } = await requireVerifierSession();
  return new VerificationApiClient(accessToken);
}
