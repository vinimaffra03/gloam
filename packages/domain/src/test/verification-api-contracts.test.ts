import { describe, expect, it } from 'vitest';
import {
  CredentialType,
  apiErrorSchema,
  completeVerificationRequestSchema,
  completeVerificationResponseSchema,
  createVerificationRequestRequestSchema,
  createVerificationRequestResponseSchema,
  meResponseSchema,
  publicVerificationRequestSchema,
  sandboxAttestationRequestSchema,
  verificationRequestSchema,
  verificationStatusSchema,
} from '../index.js';

const REQUEST_SCOPE = '11'.repeat(32);
const CLAIM_KEY = '22'.repeat(32);
const request = {
  id: '10000000-0000-4000-8000-000000000001',
  status: 'pending',
  credentialType: CredentialType.MONTHLY_INCOME_BRL,
  thresholdMinor: '600000',
  requestScope: REQUEST_SCOPE,
  providerId: 1,
  validUntil: '2000000000',
  claimKey: null,
  verifiedAt: null,
  createdAt: '2026-07-16T12:00:00.000Z',
} as const;

describe('verification API contracts', () => {
  it('keeps status values explicit and closed', () => {
    for (const status of ['pending', 'verified', 'expired', 'revoked']) {
      expect(verificationStatusSchema.parse(status)).toBe(status);
    }
    expect(() => verificationStatusSchema.parse('failed')).toThrow();
  });

  it('uses decimal strings and normalized hex32 protocol values', () => {
    expect(verificationRequestSchema.parse(request)).toEqual(request);
    expect(
      verificationRequestSchema.parse({
        ...request,
        requestScope: `0x${REQUEST_SCOPE.toUpperCase()}`,
        claimKey: `0x${CLAIM_KEY.toUpperCase()}`,
      }),
    ).toMatchObject({ requestScope: REQUEST_SCOPE, claimKey: CLAIM_KEY });

    expect(() => verificationRequestSchema.parse({ ...request, thresholdMinor: 600000 })).toThrow();
    expect(() => verificationRequestSchema.parse({ ...request, validUntil: '1.5' })).toThrow();
    expect(() => verificationRequestSchema.parse({ ...request, requestScope: '11' })).toThrow();
  });

  it('accepts only thresholdMinor when creating a request', () => {
    expect(createVerificationRequestRequestSchema.parse({ thresholdMinor: '600000' })).toEqual({
      thresholdMinor: '600000',
    });
    expect(() =>
      createVerificationRequestRequestSchema.parse({ thresholdMinor: '600000', incomeMinor: '850000' }),
    ).toThrow();
    expect(() => createVerificationRequestRequestSchema.parse({ thresholdMinor: '0' })).toThrow();
  });

  it('returns the holder URL once without adding private fields to the request', () => {
    const response = {
      request,
      holderUrl:
        'http://127.0.0.1:3113/prove/10000000-0000-4000-8000-000000000001#token=private',
    };
    expect(createVerificationRequestResponseSchema.parse(response)).toEqual(response);
    expect(() => verificationRequestSchema.parse({ ...request, holderToken: 'private' })).toThrow();
  });

  it('keeps the public holder view metadata-only', () => {
    const { createdAt: _createdAt, verifiedAt: _verifiedAt, ...publicRequest } = request;
    expect(publicVerificationRequestSchema.parse(publicRequest)).toEqual(publicRequest);
    expect(() =>
      publicVerificationRequestSchema.parse({ ...publicRequest, incomeMinor: '850000' }),
    ).toThrow();
  });

  it('keeps completion responses strict and discriminated', () => {
    expect(completeVerificationRequestSchema.parse(undefined)).toEqual({});
    expect(completeVerificationRequestSchema.parse({})).toEqual({});
    expect(() =>
      completeVerificationRequestSchema.parse({ outcome: 'verified', incomeMinor: '850000' }),
    ).toThrow();

    expect(
      completeVerificationResponseSchema.parse({ outcome: 'pending', retryAfterMs: 2000 }),
    ).toEqual({ outcome: 'pending', retryAfterMs: 2000 });
    expect(
      completeVerificationResponseSchema.parse({
        outcome: 'verified',
        verifiedAt: '2026-07-16T12:05:00.000Z',
      }),
    ).toEqual({ outcome: 'verified', verifiedAt: '2026-07-16T12:05:00.000Z' });

    expect(() =>
      completeVerificationResponseSchema.parse({
        outcome: 'verified',
        verifiedAt: '2026-07-16T12:05:00.000Z',
        incomeMinor: '850000',
      }),
    ).toThrow();
    expect(() =>
      completeVerificationResponseSchema.parse({ outcome: 'pending', retryAfterMs: 1000 }),
    ).toThrow();
  });

  it('accepts strictly claimKey for sandbox issuance', () => {
    expect(sandboxAttestationRequestSchema.parse({ claimKey: CLAIM_KEY })).toEqual({
      claimKey: CLAIM_KEY,
    });
    expect(() =>
      sandboxAttestationRequestSchema.parse({ claimKey: CLAIM_KEY, incomeMinor: '1' }),
    ).toThrow();
  });

  it('defines stable me and error envelopes', () => {
    expect(
      meResponseSchema.parse({
        user: { id: request.id, email: 'operator@gloam.local' },
        organization: {
          id: '20000000-0000-4000-8000-000000000002',
          name: 'Gloam Pilot',
          role: 'operator',
        },
      }),
    ).toBeTruthy();
    expect(apiErrorSchema.parse({ code: 'VALIDATION_ERROR', message: 'Invalid request.' })).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request.',
    });
  });
});
