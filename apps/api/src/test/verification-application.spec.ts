import { CredentialType } from '@gloam/domain';
import { describe, expect, it, vi } from 'vitest';
import {
  ChainReadUnavailableError,
  ClaimKeyConflictError,
  ClaimNotAcceptedError,
  InvalidHolderTokenError,
  MembershipConflictError,
  MembershipRequiredError,
  SandboxIssuerDisabledError,
  VerificationRequestNotPendingError,
} from '../modules/verification/application/errors.js';
import type {
  BindClaimKeyResult,
  CompleteRequestResult,
  Membership,
  PublicRequestResult,
  RevokeRequestResult,
  VerificationRecord,
  VerificationRepository,
} from '../modules/verification/application/ports/verification-repository.port.js';
import type { PublicClaimReader } from '../modules/verification/application/ports/public-claim-reader.port.js';
import type { RandomSource } from '../modules/verification/application/ports/random-source.port.js';
import type { TokenHasher } from '../modules/verification/application/ports/token-hasher.port.js';
import type { SandboxAttestationIssuer } from '../modules/verification/application/ports/sandbox-attestation-issuer.port.js';
import { VerificationApplicationService } from '../modules/verification/application/verification-application.service.js';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const SESSION_ID = '50000000-0000-4000-8000-000000000005';
const ORG_ID = '20000000-0000-4000-8000-000000000002';
const REQUEST_ID = '30000000-0000-4000-8000-000000000003';
const REQUEST_SCOPE = new Uint8Array(32).fill(0x11);
const TOKEN_BYTES = new Uint8Array(32).fill(0x22);
const HOLDER_TOKEN = Buffer.from(TOKEN_BYTES).toString('base64url');
const TOKEN_HASH = new Uint8Array(32).fill(0x33);
const CLAIM_KEY = '44'.repeat(32);
const NOW = new Date('2026-07-16T12:00:00.000Z');
const VERIFIED_AT = NOW;
const OBSERVED_AT = new Date('2026-07-16T12:04:59.000Z');
const OBSERVED_STATE = {
  network: 'undeployed',
  contractAddress: 'contract-address',
  observedAt: OBSERVED_AT,
};

const membership: Membership = {
  userId: USER_ID,
  organizationId: ORG_ID,
  organizationName: 'Gloam Pilot',
  role: 'operator',
};

function record(overrides: Partial<VerificationRecord> = {}): VerificationRecord {
  return {
    id: REQUEST_ID,
    organizationId: ORG_ID,
    createdBy: USER_ID,
    status: 'pending',
    credentialType: CredentialType.MONTHLY_INCOME_BRL,
    thresholdMinor: 600000n,
    requestScope: REQUEST_SCOPE,
    tokenHash: TOKEN_HASH,
    claimKey: null,
    providerId: 1,
    validUntil: 2_000_000_000n,
    createdAt: NOW,
    verifiedAt: null,
    ...overrides,
  };
}

function setup(options: { memberships?: Membership[]; sandboxIssuerEnabled?: boolean } = {}) {
  let inserted: VerificationRecord | undefined;
  let randomBytesCall = 0;
  const repository: VerificationRepository = {
    findMembershipsByUserId: vi.fn(async () => options.memberships ?? [membership]),
    create: vi.fn(async (input) => {
      inserted = input;
      return input;
    }),
    listByOrganization: vi.fn(async () => (inserted ? [inserted] : [])),
    findByOrganization: vi.fn(async () => inserted),
    revoke: vi.fn(async (): Promise<RevokeRequestResult> => ({
      kind: 'revoked',
      request: record({ status: 'revoked' }),
    })),
    findPublicByHolderToken: vi.fn(
      async (): Promise<PublicRequestResult> => ({ kind: 'found', request: record() }),
    ),
    bindClaimKeyByHolderToken: vi.fn(async (): Promise<BindClaimKeyResult> => ({
      kind: 'bound',
      request: record({ claimKey: Buffer.from(CLAIM_KEY, 'hex') }),
    })),
    completeByHolderToken: vi.fn(async (): Promise<CompleteRequestResult> => ({
      kind: 'verified',
      request: record({
        status: 'verified',
        claimKey: Buffer.from(CLAIM_KEY, 'hex'),
        verifiedAt: VERIFIED_AT,
      }),
    })),
  };
  const random: RandomSource = {
    randomUUID: vi.fn(() => REQUEST_ID),
    randomBytes: vi.fn((length) => {
      expect(length).toBe(32);
      randomBytesCall += 1;
      return randomBytesCall === 1 ? REQUEST_SCOPE : TOKEN_BYTES;
    }),
  };
  const hasher: TokenHasher = { sha256: vi.fn(() => TOKEN_HASH) };
  const issuer: SandboxAttestationIssuer = {
    issue: vi.fn(async (input) => ({
      providerId: input.providerId,
      incomeMinor: input.incomeMinor,
      claimKey: input.claimKey,
      credentialType: input.credentialType,
      validUntil: input.validUntil,
      signature: { announcement: { x: 1n, y: 2n }, response: 3n },
    })),
  };
  const reader: PublicClaimReader = {
    readClaim: vi.fn(async () => ({
      providerRegistered: true,
      observedState: OBSERVED_STATE,
      claim: {
        claimKey: Buffer.from(CLAIM_KEY, 'hex'),
        thresholdMinor: 600000n,
        credentialType: 1,
        validUntil: 2_000_000_000n,
        providerId: 1,
      },
    })),
  };
  const service = new VerificationApplicationService(repository, random, hasher, issuer, reader, {
    now: () => NOW,
    requestTtlSeconds: 604800,
    providerId: 1,
    holderBaseUrl: 'http://127.0.0.1:3113',
    sandboxIncomeMinor: 850000n,
    sandboxIssuerEnabled: options.sandboxIssuerEnabled ?? true,
  });
  return { service, repository, hasher, issuer, reader, getInserted: () => inserted };
}

describe('VerificationApplicationService', () => {
  it('creates request-scoped metadata and persists only a token hash', async () => {
    const { service, hasher, getInserted } = setup();

    const response = await service.create(
      { userId: USER_ID, sessionId: SESSION_ID, email: 'operator@gloam.local' },
      { thresholdMinor: '600000' },
    );

    const inserted = getInserted();
    expect(inserted).toMatchObject({
      id: REQUEST_ID,
      organizationId: ORG_ID,
      thresholdMinor: 600000n,
      providerId: 1,
      validUntil: 1_784_808_000n,
      status: 'pending',
    });
    expect(inserted?.requestScope).toEqual(REQUEST_SCOPE);
    expect(inserted?.tokenHash).toEqual(TOKEN_HASH);
    expect(hasher.sha256).toHaveBeenCalledWith(TOKEN_BYTES);
    expect(response.holderUrl).toContain(`/prove/${REQUEST_ID}#token=`);
    expect(inserted).not.toHaveProperty('holderToken');
    expect(Buffer.from(inserted?.tokenHash ?? []).toString('base64url')).not.toBe(
      response.holderUrl.split('#token=')[1],
    );
  });

  it('requires exactly one database membership', async () => {
    await expect(
      setup({ memberships: [] }).service.getMe({
        userId: USER_ID,
        sessionId: SESSION_ID,
        email: null,
      }),
    ).rejects.toThrow(MembershipRequiredError);
    await expect(
      setup({ memberships: [membership, { ...membership, organizationId: REQUEST_ID }] }).service.getMe({
        userId: USER_ID,
        sessionId: SESSION_ID,
        email: null,
      }),
    ).rejects.toThrow(MembershipConflictError);
  });

  it('does not leak whether a holder request exists when token matching fails', async () => {
    const { service, repository } = setup();
    vi.mocked(repository.findPublicByHolderToken).mockResolvedValue({ kind: 'unauthorized' });
    await expect(service.getPublic(REQUEST_ID, 'wrong-token')).rejects.toThrow(
      InvalidHolderTokenError,
    );
  });

  it('signs fixed Ana income before atomically binding the claim key', async () => {
    const { service, repository, issuer } = setup();
    const order: string[] = [];
    vi.mocked(issuer.issue).mockImplementation(async (input) => {
      order.push('signed');
      return {
        ...input,
        signature: { announcement: { x: 1n, y: 2n }, response: 3n },
      };
    });
    vi.mocked(repository.bindClaimKeyByHolderToken).mockImplementation(async () => {
      order.push('bound');
      return { kind: 'bound', request: record({ claimKey: Buffer.from(CLAIM_KEY, 'hex') }) };
    });

    const response = await service.issueSandboxAttestation(REQUEST_ID, HOLDER_TOKEN, {
      claimKey: CLAIM_KEY,
    });

    expect(issuer.issue).toHaveBeenCalledWith({
      incomeMinor: 850000n,
      claimKey: CLAIM_KEY,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: 2_000_000_000n,
      providerId: 1,
    });
    expect(response.incomeMinor).toBe('850000');
    expect(order).toEqual(['signed', 'bound']);
  });

  it('fails closed before holder lookup when the synthetic sandbox issuer is disabled', async () => {
    const { service, repository, issuer } = setup({ sandboxIssuerEnabled: false });

    await expect(
      service.issueSandboxAttestation(REQUEST_ID, HOLDER_TOKEN, { claimKey: CLAIM_KEY }),
    ).rejects.toThrow(SandboxIssuerDisabledError);
    expect(repository.findPublicByHolderToken).not.toHaveBeenCalled();
    expect(issuer.issue).not.toHaveBeenCalled();
  });

  it('does not bind a claim key when signing fails', async () => {
    const { service, repository, issuer } = setup();
    vi.mocked(issuer.issue).mockRejectedValue(new Error('signer unavailable'));

    await expect(
      service.issueSandboxAttestation(REQUEST_ID, HOLDER_TOKEN, { claimKey: CLAIM_KEY }),
    ).rejects.toThrow('signer unavailable');
    expect(repository.bindClaimKeyByHolderToken).not.toHaveBeenCalled();
  });

  it('rejects an already-bound different key without invoking the signer', async () => {
    const { service, repository, issuer } = setup();
    vi.mocked(repository.findPublicByHolderToken).mockResolvedValue({
      kind: 'found',
      request: record({ claimKey: new Uint8Array(32).fill(0x99) }),
    });

    await expect(
      service.issueSandboxAttestation(REQUEST_ID, HOLDER_TOKEN, { claimKey: CLAIM_KEY }),
    ).rejects.toThrow(ClaimKeyConflictError);
    expect(issuer.issue).not.toHaveBeenCalled();
    expect(repository.bindClaimKeyByHolderToken).not.toHaveBeenCalled();
  });

  it('discards the signature when a conflicting claim key wins the bind race', async () => {
    const { service, repository, issuer } = setup();
    vi.mocked(repository.bindClaimKeyByHolderToken).mockResolvedValue({ kind: 'claim-key-conflict' });

    await expect(
      service.issueSandboxAttestation(REQUEST_ID, HOLDER_TOKEN, { claimKey: CLAIM_KEY }),
    ).rejects.toThrow(ClaimKeyConflictError);
    expect(issuer.issue).toHaveBeenCalledOnce();
  });

  it('discards the signature when the request is revoked before the bind', async () => {
    const { service, repository, issuer } = setup();
    vi.mocked(repository.bindClaimKeyByHolderToken).mockResolvedValue({
      kind: 'not-pending',
      status: 'revoked',
    });

    await expect(
      service.issueSandboxAttestation(REQUEST_ID, HOLDER_TOKEN, { claimKey: CLAIM_KEY }),
    ).rejects.toThrow(VerificationRequestNotPendingError);
    expect(issuer.issue).toHaveBeenCalledOnce();
  });

  it('returns pending while the exact claim is not indexed', async () => {
    const { service, repository, reader } = setup();
    vi.mocked(repository.findPublicByHolderToken).mockResolvedValue({
      kind: 'found',
      request: record({ claimKey: Buffer.from(CLAIM_KEY, 'hex') }),
    });
    vi.mocked(reader.readClaim).mockResolvedValue({
      providerRegistered: true,
      observedState: OBSERVED_STATE,
      claim: null,
    });

    await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).resolves.toEqual({
      outcome: 'pending',
      retryAfterMs: 2000,
    });
    expect(repository.completeByHolderToken).not.toHaveBeenCalled();
  });

  it('accepts only an exact public claim and persists verification atomically', async () => {
    const { service, repository } = setup();
    const bound = record({ claimKey: Buffer.from(CLAIM_KEY, 'hex') });
    vi.mocked(repository.findPublicByHolderToken).mockResolvedValue({ kind: 'found', request: bound });

    await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).resolves.toEqual({
      outcome: 'verified',
      verifiedAt: VERIFIED_AT.toISOString(),
    });
    expect(repository.completeByHolderToken).toHaveBeenCalledWith(
      REQUEST_ID,
      TOKEN_HASH,
      expect.objectContaining({
        claimKey: bound.claimKey,
        thresholdMinor: 600000n,
        credentialType: 1,
        validUntil: 2_000_000_000n,
        providerId: 1,
      }),
      {
        network: 'undeployed',
        contractAddress: 'contract-address',
        observedAt: OBSERVED_AT,
      },
      VERIFIED_AT,
      BigInt(Math.floor(NOW.getTime() / 1000)),
    );
  });

  it('fails closed with one public error for mismatched claims and removed providers', async () => {
    const { service, repository, reader } = setup();
    vi.mocked(repository.findPublicByHolderToken).mockResolvedValue({
      kind: 'found',
      request: record({ claimKey: Buffer.from(CLAIM_KEY, 'hex') }),
    });
    const exactClaim = {
      claimKey: Buffer.from(CLAIM_KEY, 'hex'),
      thresholdMinor: 600000n,
      credentialType: 1,
      validUntil: 2_000_000_000n,
      providerId: 1,
    };
    for (const mismatchedClaim of [
      { ...exactClaim, claimKey: new Uint8Array(32).fill(0xaa) },
      { ...exactClaim, thresholdMinor: 599999n },
      { ...exactClaim, credentialType: 2 },
      { ...exactClaim, validUntil: 1_999_999_999n },
      { ...exactClaim, providerId: 2 },
    ]) {
      vi.mocked(reader.readClaim).mockResolvedValue({
        providerRegistered: true,
        observedState: OBSERVED_STATE,
        claim: mismatchedClaim,
      });
      await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).rejects.toThrow(
        ClaimNotAcceptedError,
      );
    }

    vi.mocked(reader.readClaim).mockResolvedValue({
      providerRegistered: false,
      observedState: OBSERVED_STATE,
      claim: exactClaim,
    });
    await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).rejects.toThrow(
      ClaimNotAcceptedError,
    );
    expect(repository.completeByHolderToken).not.toHaveBeenCalled();
  });

  it('maps reader failures to a controlled chain-read error', async () => {
    const { service, repository, reader } = setup();
    vi.mocked(repository.findPublicByHolderToken).mockResolvedValue({
      kind: 'found',
      request: record({ claimKey: Buffer.from(CLAIM_KEY, 'hex') }),
    });
    vi.mocked(reader.readClaim).mockRejectedValue(new Error('indexer offline'));

    await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).rejects.toThrow(
      ChainReadUnavailableError,
    );
  });

  it('never reads the chain for terminal requests and keeps verified completion idempotent', async () => {
    const { service, repository, reader } = setup();
    for (const status of ['expired', 'revoked'] as const) {
      vi.mocked(repository.findPublicByHolderToken).mockResolvedValueOnce({
        kind: 'found',
        request: record({ status, claimKey: Buffer.from(CLAIM_KEY, 'hex') }),
      });
      await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).rejects.toThrow(
        VerificationRequestNotPendingError,
      );
    }

    vi.mocked(repository.findPublicByHolderToken).mockResolvedValueOnce({
      kind: 'found',
      request: record({
        status: 'verified',
        claimKey: Buffer.from(CLAIM_KEY, 'hex'),
        verifiedAt: VERIFIED_AT,
      }),
    });
    await expect(service.complete(REQUEST_ID, HOLDER_TOKEN)).resolves.toEqual({
      outcome: 'verified',
      verifiedAt: VERIFIED_AT.toISOString(),
    });
    expect(reader.readClaim).not.toHaveBeenCalled();
  });
});
