import type { CredentialType, VerificationStatus } from '@gloam/domain';
import type {
  PublicClaimObservedState,
  PublicClaimSnapshot,
} from './public-claim-reader.port.js';

export interface Membership {
  readonly userId: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly role: 'operator';
}

export interface VerificationRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly createdBy: string;
  readonly status: VerificationStatus;
  readonly credentialType: CredentialType;
  readonly thresholdMinor: bigint;
  readonly requestScope: Uint8Array;
  readonly tokenHash: Uint8Array;
  readonly claimKey: Uint8Array | null;
  readonly providerId: number;
  readonly validUntil: bigint;
  readonly createdAt: Date;
  readonly verifiedAt: Date | null;
}

export type RevokeRequestResult =
  | { readonly kind: 'revoked'; readonly request: VerificationRecord }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'not-pending'; readonly status: VerificationStatus };

export type PublicRequestResult =
  | { readonly kind: 'found'; readonly request: VerificationRecord }
  | { readonly kind: 'unauthorized' };

export type BindClaimKeyResult =
  | { readonly kind: 'bound'; readonly request: VerificationRecord }
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'claim-key-conflict' }
  | { readonly kind: 'not-pending'; readonly status: VerificationStatus };

export type CompleteRequestResult =
  | { readonly kind: 'verified'; readonly request: VerificationRecord }
  | { readonly kind: 'already-verified'; readonly request: VerificationRecord }
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'claim-not-accepted' }
  | { readonly kind: 'not-pending'; readonly status: VerificationStatus };

export interface VerificationRepository {
  findMembershipsByUserId(userId: string): Promise<Membership[]>;
  create(record: VerificationRecord): Promise<VerificationRecord>;
  listByOrganization(organizationId: string, nowUnixSeconds: bigint): Promise<VerificationRecord[]>;
  findByOrganization(
    organizationId: string,
    requestId: string,
    nowUnixSeconds: bigint,
  ): Promise<VerificationRecord | undefined>;
  revoke(
    organizationId: string,
    requestId: string,
    actorUserId: string,
    nowUnixSeconds: bigint,
  ): Promise<RevokeRequestResult>;
  findPublicByHolderToken(
    requestId: string,
    tokenHash: Uint8Array,
    nowUnixSeconds: bigint,
  ): Promise<PublicRequestResult>;
  bindClaimKeyByHolderToken(
    requestId: string,
    tokenHash: Uint8Array,
    claimKey: Uint8Array,
    nowUnixSeconds: bigint,
  ): Promise<BindClaimKeyResult>;
  completeByHolderToken(
    requestId: string,
    tokenHash: Uint8Array,
    claim: PublicClaimSnapshot,
    observedState: PublicClaimObservedState,
    verifiedAt: Date,
    nowUnixSeconds: bigint,
  ): Promise<CompleteRequestResult>;
}

export const VERIFICATION_REPOSITORY = Symbol('VerificationRepository');
