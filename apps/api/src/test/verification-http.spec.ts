import { CredentialType } from '@gloam/domain';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AUTH_TOKEN_VERIFIER } from '../modules/auth/application/ports/auth-token-verifier.port.js';
import { AUTH_SESSION_LIVENESS } from '../modules/auth/application/ports/auth-session-liveness.port.js';
import { SupabaseAuthGuard } from '../modules/auth/presentation/http/supabase-auth.guard.js';
import { VerificationApplicationService } from '../modules/verification/application/verification-application.service.js';
import {
  ChainReadUnavailableError,
  ClaimNotAcceptedError,
  SandboxIssuerDisabledError,
} from '../modules/verification/application/errors.js';
import { PublicVerificationController } from '../modules/verification/presentation/http/public-verification.controller.js';
import { VerificationController } from '../modules/verification/presentation/http/verification.controller.js';
import { ApiExceptionFilter } from '../shared/filters/api-exception.filter.js';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const ORG_ID = '20000000-0000-4000-8000-000000000002';
const REQUEST_ID = '30000000-0000-4000-8000-000000000003';
const TOKEN = Buffer.from(new Uint8Array(32).fill(0x44)).toString('base64url');
const CLAIM_KEY = '55'.repeat(32);
const verificationRequest = {
  id: REQUEST_ID,
  status: 'pending' as const,
  credentialType: CredentialType.MONTHLY_INCOME_BRL,
  thresholdMinor: '600000',
  requestScope: '11'.repeat(32),
  providerId: 1,
  validUntil: '2000000000',
  claimKey: null,
  verifiedAt: null,
  createdAt: '2026-07-16T12:00:00.000Z',
};

describe('verification HTTP routes', () => {
  let app: INestApplication;
  const service = {
    getMe: vi.fn(async () => ({
      user: { id: USER_ID, email: 'operator@gloam.local' },
      organization: { id: ORG_ID, name: 'Gloam Pilot', role: 'operator' as const },
    })),
    create: vi.fn(async () => ({
      request: verificationRequest,
      holderUrl: `http://127.0.0.1:3113/prove/${REQUEST_ID}#token=${TOKEN}`,
    })),
    list: vi.fn(async () => [verificationRequest]),
    get: vi.fn(async () => verificationRequest),
    revoke: vi.fn(async () => ({ ...verificationRequest, status: 'revoked' as const })),
    getPublic: vi.fn(async () => {
      const {
        createdAt: _createdAt,
        verifiedAt: _verifiedAt,
        ...publicRequest
      } = verificationRequest;
      return publicRequest;
    }),
    complete: vi.fn(async () => ({ outcome: 'pending' as const, retryAfterMs: 2000 as const })),
    issueSandboxAttestation: vi.fn(async () => ({
      providerId: 1,
      incomeMinor: '850000',
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: '2000000000',
      signature: { announcement: { x: '1', y: '2' }, response: '3' },
    })),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [VerificationController, PublicVerificationController],
      providers: [
        { provide: VerificationApplicationService, useValue: service },
        {
          provide: AUTH_TOKEN_VERIFIER,
          useValue: {
            verify: async () => ({
                userId: USER_ID,
                sessionId: '40000000-0000-4000-8000-000000000004',
                email: 'operator@gloam.local',
            }),
          },
        },
        {
          provide: AUTH_SESSION_LIVENESS,
          useValue: { requireActiveSession: async () => undefined },
        },
        SupabaseAuthGuard,
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => app?.close());

  it('exposes the authenticated request lifecycle endpoints', async () => {
    await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', 'Bearer signed-jwt')
      .expect(200)
      .expect(({ body }) => {
        expect(body).not.toHaveProperty('sessionId');
        expect(body.user).not.toHaveProperty('sessionId');
      });
    await request(app.getHttpServer())
      .post('/v1/verification-requests')
      .set('Authorization', 'Bearer signed-jwt')
      .send({ thresholdMinor: '600000' })
      .expect(201);
    await request(app.getHttpServer())
      .get('/v1/verification-requests')
      .set('Authorization', 'Bearer signed-jwt')
      .expect(200);
    await request(app.getHttpServer())
      .get(`/v1/verification-requests/${REQUEST_ID}`)
      .set('Authorization', 'Bearer signed-jwt')
      .expect(200);
    await request(app.getHttpServer())
      .post(`/v1/verification-requests/${REQUEST_ID}/revoke`)
      .set('Authorization', 'Bearer signed-jwt')
      .expect(201);
  });

  it('exposes holder read, strict sandbox issuance, and server-decided completion', async () => {
    await request(app.getHttpServer())
      .get(`/v1/public/verification-requests/${REQUEST_ID}`)
      .set('Authorization', `Holder ${TOKEN}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/sandbox-attestation`)
      .set('Authorization', `Holder ${TOKEN}`)
      .send({ claimKey: CLAIM_KEY })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/sandbox-attestation`)
      .set('Authorization', `Holder ${TOKEN}`)
      .send({ claimKey: CLAIM_KEY, incomeMinor: '1' })
      .expect(400)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'VALIDATION_ERROR' }));
    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/complete`)
      .set('Authorization', `Holder ${TOKEN}`)
      .expect(200)
      .expect({ outcome: 'pending', retryAfterMs: 2000 });
    expect(service.complete).toHaveBeenCalledWith(REQUEST_ID, TOKEN);

    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/complete`)
      .set('Authorization', `Holder ${TOKEN}`)
      .send({ outcome: 'verified', incomeMinor: '850000' })
      .expect(400)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'VALIDATION_ERROR' }));

    service.complete.mockRejectedValueOnce(new ClaimNotAcceptedError());
    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/complete`)
      .set('Authorization', `Holder ${TOKEN}`)
      .send({})
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'CLAIM_NOT_ACCEPTED' }));

    service.complete.mockRejectedValueOnce(new ChainReadUnavailableError());
    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/complete`)
      .set('Authorization', `Holder ${TOKEN}`)
      .send({})
      .expect(503)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'CHAIN_READ_UNAVAILABLE' }));
  });

  it('returns a friendly 404 when the synthetic sandbox issuer is disabled', async () => {
    service.issueSandboxAttestation.mockRejectedValueOnce(new SandboxIssuerDisabledError());

    await request(app.getHttpServer())
      .post(`/v1/public/verification-requests/${REQUEST_ID}/sandbox-attestation`)
      .set('Authorization', `Holder ${TOKEN}`)
      .send({ claimKey: CLAIM_KEY })
      .expect(404)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          code: 'SANDBOX_ISSUER_DISABLED',
          message: 'The synthetic sandbox issuer is disabled.',
        }),
      );
  });
});
