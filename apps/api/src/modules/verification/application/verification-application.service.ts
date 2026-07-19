import {
  ClaimKey,
  CredentialType,
  Threshold,
  credentialTypeToCode,
  type AttestationResponse,
  type CompleteVerificationResponse,
  type CreateVerificationRequestRequest,
  type CreateVerificationRequestResponse,
  type MeResponse,
  type PublicVerificationRequestDTO,
  type SandboxAttestationRequest,
  type VerificationRequestDTO,
} from '@gloam/domain';
import type { AuthenticatedUser } from '../../auth/application/ports/auth-token-verifier.port.js';
import {
  ClaimKeyConflictError,
  ChainReadUnavailableError,
  ClaimNotAcceptedError,
  InvalidHolderTokenError,
  MembershipConflictError,
  MembershipRequiredError,
  SandboxIssuerDisabledError,
  VerificationRequestNotFoundError,
  VerificationRequestNotPendingError,
} from './errors.js';
import { InvalidConfigurationError } from '../../../shared/errors/invalid-configuration.error.js';
import type {
  PublicClaimReader,
  PublicClaimSnapshot,
} from './ports/public-claim-reader.port.js';
import type { RandomSource } from './ports/random-source.port.js';
import type { SandboxAttestationIssuer } from './ports/sandbox-attestation-issuer.port.js';
import type { TokenHasher } from './ports/token-hasher.port.js';
import type {
  Membership,
  VerificationRecord,
  VerificationRepository,
} from './ports/verification-repository.port.js';

export interface VerificationApplicationConfig {
  readonly now: () => Date;
  readonly requestTtlSeconds: number;
  readonly providerId: number;
  readonly holderBaseUrl: string;
  readonly sandboxIncomeMinor: bigint;
  readonly sandboxIssuerEnabled: boolean;
}

export class VerificationApplicationService {
  constructor(
    private readonly repository: VerificationRepository,
    private readonly random: RandomSource,
    private readonly tokenHasher: TokenHasher,
    private readonly sandboxIssuer: SandboxAttestationIssuer,
    private readonly publicClaimReader: PublicClaimReader,
    private readonly config: VerificationApplicationConfig,
  ) {
    if (!Number.isSafeInteger(config.requestTtlSeconds) || config.requestTtlSeconds <= 0) {
      throw new InvalidConfigurationError('GLOAM_REQUEST_TTL_SECONDS must be a positive integer.');
    }
  }

  async getMe(actor: AuthenticatedUser): Promise<MeResponse> {
    const membership = await this.resolveMembership(actor.userId);
    return {
      user: { id: actor.userId, email: actor.email },
      organization: {
        id: membership.organizationId,
        name: membership.organizationName,
        role: membership.role,
      },
    };
  }

  async create(
    actor: AuthenticatedUser,
    input: CreateVerificationRequestRequest,
  ): Promise<CreateVerificationRequestResponse> {
    const membership = await this.resolveMembership(actor.userId);
    const now = this.config.now();
    const nowUnixSeconds = BigInt(Math.floor(now.getTime() / 1000));
    const requestScope = this.random.randomBytes(32);
    const holderTokenBytes = this.random.randomBytes(32);
    const holderToken = Buffer.from(holderTokenBytes).toString('base64url');
    const id = this.random.randomUUID();
    const record: VerificationRecord = {
      id,
      organizationId: membership.organizationId,
      createdBy: actor.userId,
      status: 'pending',
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      thresholdMinor: Threshold.of(BigInt(input.thresholdMinor)).value,
      requestScope,
      tokenHash: this.tokenHasher.sha256(holderTokenBytes),
      claimKey: null,
      providerId: this.config.providerId,
      validUntil: nowUnixSeconds + BigInt(this.config.requestTtlSeconds),
      createdAt: now,
      verifiedAt: null,
    };
    const created = await this.repository.create(record);
    const baseUrl = this.config.holderBaseUrl.replace(/\/$/, '');
    return {
      request: this.toDto(created),
      holderUrl: `${baseUrl}/prove/${created.id}#token=${holderToken}`,
    };
  }

  async list(actor: AuthenticatedUser): Promise<VerificationRequestDTO[]> {
    const membership = await this.resolveMembership(actor.userId);
    const records = await this.repository.listByOrganization(
      membership.organizationId,
      this.nowUnixSeconds(),
    );
    return records.map((record) => this.toDto(record));
  }

  async get(actor: AuthenticatedUser, requestId: string): Promise<VerificationRequestDTO> {
    const membership = await this.resolveMembership(actor.userId);
    const record = await this.repository.findByOrganization(
      membership.organizationId,
      requestId,
      this.nowUnixSeconds(),
    );
    if (!record) throw new VerificationRequestNotFoundError();
    return this.toDto(record);
  }

  async revoke(actor: AuthenticatedUser, requestId: string): Promise<VerificationRequestDTO> {
    const membership = await this.resolveMembership(actor.userId);
    const result = await this.repository.revoke(
      membership.organizationId,
      requestId,
      actor.userId,
      this.nowUnixSeconds(),
    );
    if (result.kind === 'not-found') throw new VerificationRequestNotFoundError();
    if (result.kind === 'not-pending') throw new VerificationRequestNotPendingError();
    return this.toDto(result.request);
  }

  async getPublic(requestId: string, holderToken: string): Promise<PublicVerificationRequestDTO> {
    const tokenHash = this.hashHolderToken(holderToken);
    const result = await this.repository.findPublicByHolderToken(
      requestId,
      tokenHash,
      this.nowUnixSeconds(),
    );
    if (result.kind === 'unauthorized') throw new InvalidHolderTokenError();
    return this.toPublicDto(result.request);
  }

  async issueSandboxAttestation(
    requestId: string,
    holderToken: string,
    input: SandboxAttestationRequest,
  ): Promise<AttestationResponse> {
    if (!this.config.sandboxIssuerEnabled) throw new SandboxIssuerDisabledError();
    const tokenHash = this.hashHolderToken(holderToken);
    const claimKey = ClaimKey.fromHex(input.claimKey);
    const candidate = await this.repository.findPublicByHolderToken(
      requestId,
      tokenHash,
      this.nowUnixSeconds(),
    );
    if (candidate.kind === 'unauthorized') throw new InvalidHolderTokenError();
    if (candidate.request.status !== 'pending') throw new VerificationRequestNotPendingError();
    if (
      candidate.request.claimKey &&
      !Buffer.from(candidate.request.claimKey).equals(Buffer.from(claimKey.toBytes()))
    ) {
      throw new ClaimKeyConflictError();
    }

    const issued = await this.sandboxIssuer.issue({
      providerId: candidate.request.providerId,
      incomeMinor: this.config.sandboxIncomeMinor,
      claimKey: claimKey.toHex(),
      credentialType: candidate.request.credentialType,
      validUntil: candidate.request.validUntil,
    });

    const result = await this.repository.bindClaimKeyByHolderToken(
      requestId,
      tokenHash,
      claimKey.toBytes(),
      this.nowUnixSeconds(),
    );
    if (result.kind === 'unauthorized') throw new InvalidHolderTokenError();
    if (result.kind === 'claim-key-conflict') throw new ClaimKeyConflictError();
    if (result.kind === 'not-pending') throw new VerificationRequestNotPendingError();

    return {
      providerId: issued.providerId,
      incomeMinor: issued.incomeMinor.toString(),
      claimKey: issued.claimKey,
      credentialType: issued.credentialType,
      validUntil: issued.validUntil.toString(),
      signature: {
        announcement: {
          x: issued.signature.announcement.x.toString(),
          y: issued.signature.announcement.y.toString(),
        },
        response: issued.signature.response.toString(),
      },
    };
  }

  async complete(
    requestId: string,
    holderToken: string,
  ): Promise<CompleteVerificationResponse> {
    const tokenHash = this.hashHolderToken(holderToken);
    const candidate = await this.repository.findPublicByHolderToken(
      requestId,
      tokenHash,
      this.nowUnixSeconds(),
    );
    if (candidate.kind === 'unauthorized') throw new InvalidHolderTokenError();
    if (candidate.request.status === 'verified') {
      return this.toVerifiedResponse(candidate.request);
    }
    if (candidate.request.status !== 'pending') throw new VerificationRequestNotPendingError();
    if (!candidate.request.claimKey) throw new ClaimNotAcceptedError();

    let readResult: Awaited<ReturnType<PublicClaimReader['readClaim']>>;
    try {
      readResult = await this.publicClaimReader.readClaim(
        candidate.request.claimKey,
        candidate.request.providerId,
      );
    } catch {
      throw new ChainReadUnavailableError();
    }
    if (!readResult.claim) return { outcome: 'pending', retryAfterMs: 2000 };
    if (
      !readResult.providerRegistered ||
      !this.matchesExpectedClaim(candidate.request, readResult.claim)
    ) {
      throw new ClaimNotAcceptedError();
    }

    const verifiedAt = this.config.now();
    const completed = await this.repository.completeByHolderToken(
      requestId,
      tokenHash,
      readResult.claim,
      readResult.observedState,
      verifiedAt,
      BigInt(Math.floor(verifiedAt.getTime() / 1000)),
    );
    if (completed.kind === 'unauthorized') throw new InvalidHolderTokenError();
    if (completed.kind === 'claim-not-accepted') throw new ClaimNotAcceptedError();
    if (completed.kind === 'not-pending') throw new VerificationRequestNotPendingError();
    return this.toVerifiedResponse(completed.request);
  }

  private async resolveMembership(userId: string): Promise<Membership> {
    const memberships = await this.repository.findMembershipsByUserId(userId);
    if (memberships.length === 0) throw new MembershipRequiredError();
    if (memberships.length !== 1) throw new MembershipConflictError();
    return memberships[0] as Membership;
  }

  private hashHolderToken(holderToken: string): Uint8Array {
    if (!/^[A-Za-z0-9_-]{43}$/.test(holderToken)) throw new InvalidHolderTokenError();
    const decoded = Buffer.from(holderToken, 'base64url');
    if (decoded.length !== 32 || decoded.toString('base64url') !== holderToken) {
      throw new InvalidHolderTokenError();
    }
    return this.tokenHasher.sha256(decoded);
  }

  private nowUnixSeconds(): bigint {
    return BigInt(Math.floor(this.config.now().getTime() / 1000));
  }

  private toDto(record: VerificationRecord): VerificationRequestDTO {
    return {
      ...this.toPublicDto(record),
      verifiedAt: record.verifiedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
    };
  }

  private matchesExpectedClaim(
    request: VerificationRecord,
    claim: PublicClaimSnapshot,
  ): boolean {
    return (
      request.claimKey !== null &&
      Buffer.from(request.claimKey).equals(Buffer.from(claim.claimKey)) &&
      claim.thresholdMinor === request.thresholdMinor &&
      claim.credentialType === credentialTypeToCode(request.credentialType) &&
      claim.validUntil === request.validUntil &&
      claim.providerId === request.providerId
    );
  }

  private toVerifiedResponse(record: VerificationRecord): CompleteVerificationResponse {
    if (!record.verifiedAt) throw new Error('Verified request is missing verifiedAt.');
    return { outcome: 'verified', verifiedAt: record.verifiedAt.toISOString() };
  }

  private toPublicDto(record: VerificationRecord): PublicVerificationRequestDTO {
    return {
      id: record.id,
      status: record.status,
      credentialType: record.credentialType,
      thresholdMinor: record.thresholdMinor.toString(),
      requestScope: Buffer.from(record.requestScope).toString('hex'),
      providerId: record.providerId,
      validUntil: record.validUntil.toString(),
      claimKey: record.claimKey ? Buffer.from(record.claimKey).toString('hex') : null,
    };
  }
}
