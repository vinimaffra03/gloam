import {
  CredentialType,
  credentialTypeToCode,
  type VerificationStatus,
} from '@gloam/domain';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { PgDatabaseService } from '../../../persistence/infrastructure/drizzle/pg-database.service.js';
import {
  organizationMembers,
  organizations,
  verificationEvents,
  verificationRequests,
  verificationResults,
} from '../../../persistence/infrastructure/drizzle/schema.js';
import type {
  PublicClaimObservedState,
  PublicClaimSnapshot,
} from '../../application/ports/public-claim-reader.port.js';
import type {
  BindClaimKeyResult,
  CompleteRequestResult,
  Membership,
  PublicRequestResult,
  RevokeRequestResult,
  VerificationRecord,
  VerificationRepository,
} from '../../application/ports/verification-repository.port.js';

type VerificationRow = typeof verificationRequests.$inferSelect;

interface RawVerificationRow {
  readonly id: string;
  readonly organization_id: string;
  readonly created_by: string;
  readonly status: string;
  readonly credential_type: number | string;
  readonly threshold_minor: string;
  readonly request_scope: Buffer;
  readonly token_hash: Buffer;
  readonly claim_key: Buffer | null;
  readonly provider_id: string;
  readonly valid_until: string;
  readonly created_at: Date | string;
  readonly verified_at: Date | string | null;
}

const REQUEST_COLUMNS = sql.raw(`
  id, organization_id, created_by, status, credential_type,
  threshold_minor, request_scope, token_hash, claim_key,
  provider_id, valid_until, created_at, verified_at
`);

@Injectable()
export class PgVerificationRepository implements VerificationRepository {
  constructor(@Inject(PgDatabaseService) private readonly database: PgDatabaseService) {}

  async findMembershipsByUserId(userId: string): Promise<Membership[]> {
    const rows = await this.database.db
      .select({
        userId: organizationMembers.userId,
        organizationId: organizationMembers.organizationId,
        organizationName: organizations.name,
        role: organizationMembers.role,
      })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
      .where(eq(organizationMembers.userId, userId))
      .orderBy(organizationMembers.createdAt)
      .limit(2);

    return rows.map((row) => {
      if (row.role !== 'operator') throw new Error('Unsupported organization role in database.');
      return { ...row, role: 'operator' };
    });
  }

  async create(record: VerificationRecord): Promise<VerificationRecord> {
    return this.database.db.transaction(async (transaction) => {
      const [row] = await transaction
        .insert(verificationRequests)
        .values({
          id: record.id,
          organizationId: record.organizationId,
          createdBy: record.createdBy,
          credentialType: 1,
          thresholdMinor: record.thresholdMinor.toString(),
          requestScope: Buffer.from(record.requestScope),
          tokenHash: Buffer.from(record.tokenHash),
          claimKey: null,
          providerId: record.providerId.toString(),
          validUntil: record.validUntil.toString(),
          status: 'pending',
          createdAt: record.createdAt,
          updatedAt: record.createdAt,
        })
        .returning();
      if (!row) throw new Error('Expected the request insert to return one row.');
      await transaction.insert(verificationEvents).values({
        organizationId: record.organizationId,
        requestId: record.id,
        actorUserId: record.createdBy,
        eventType: 'created',
        createdAt: record.createdAt,
      });
      return this.toRecord(row);
    });
  }

  async listByOrganization(
    organizationId: string,
    nowUnixSeconds: bigint,
  ): Promise<VerificationRecord[]> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(sql`
        with expired as (
          update gloam_private.verification_requests
          set status = 'expired', updated_at = now()
          where organization_id = ${organizationId}::uuid
            and status = 'pending'
            and valid_until <= ${nowUnixSeconds.toString()}::numeric
          returning id, organization_id
        )
        insert into gloam_private.verification_events (
          organization_id, request_id, event_type
        )
        select organization_id, id, 'expired' from expired
      `);
      const rows = await transaction
        .select()
        .from(verificationRequests)
        .where(eq(verificationRequests.organizationId, organizationId))
        .orderBy(desc(verificationRequests.createdAt))
        .limit(50);
      return rows.map((row) => this.toRecord(row));
    });
  }

  async findByOrganization(
    organizationId: string,
    requestId: string,
    nowUnixSeconds: bigint,
  ): Promise<VerificationRecord | undefined> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(sql`
        with expired as (
          update gloam_private.verification_requests
          set status = 'expired', updated_at = now()
          where id = ${requestId}::uuid
            and organization_id = ${organizationId}::uuid
            and status = 'pending'
            and valid_until <= ${nowUnixSeconds.toString()}::numeric
          returning id, organization_id
        )
        insert into gloam_private.verification_events (
          organization_id, request_id, event_type
        )
        select organization_id, id, 'expired' from expired
      `);
      const [row] = await transaction
        .select()
        .from(verificationRequests)
        .where(
          and(
            eq(verificationRequests.id, requestId),
            eq(verificationRequests.organizationId, organizationId),
          ),
        )
        .limit(1);
      return row ? this.toRecord(row) : undefined;
    });
  }

  async revoke(
    organizationId: string,
    requestId: string,
    actorUserId: string,
    nowUnixSeconds: bigint,
  ): Promise<RevokeRequestResult> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(sql`
        with expired as (
          update gloam_private.verification_requests
          set status = 'expired', updated_at = now()
          where id = ${requestId}::uuid
            and organization_id = ${organizationId}::uuid
            and status = 'pending'
            and valid_until <= ${nowUnixSeconds.toString()}::numeric
          returning id, organization_id
        )
        insert into gloam_private.verification_events (
          organization_id, request_id, event_type
        )
        select organization_id, id, 'expired' from expired
      `);
      const selected = await transaction.execute(sql`
        select ${REQUEST_COLUMNS}
        from gloam_private.verification_requests
        where id = ${requestId}::uuid and organization_id = ${organizationId}::uuid
        for update
      `);
      const current = selected.rows[0] as unknown as RawVerificationRow | undefined;
      if (!current) return { kind: 'not-found' };
      if (current.status !== 'pending') {
        return { kind: 'not-pending', status: current.status as VerificationStatus };
      }
      const updated = await transaction.execute(sql`
        update gloam_private.verification_requests
        set status = 'revoked', revoked_at = now(), updated_at = now()
        where id = ${requestId}::uuid and organization_id = ${organizationId}::uuid
        returning ${REQUEST_COLUMNS}
      `);
      await transaction.execute(sql`
        insert into gloam_private.verification_events (
          organization_id, request_id, actor_user_id, event_type
        ) values (
          ${organizationId}::uuid,
          ${requestId}::uuid,
          ${actorUserId}::uuid,
          'revoked'
        )
      `);
      return { kind: 'revoked', request: this.toRecord(this.fromRaw(this.firstRaw(updated.rows))) };
    });
  }

  async findPublicByHolderToken(
    requestId: string,
    tokenHash: Uint8Array,
    nowUnixSeconds: bigint,
  ): Promise<PublicRequestResult> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(sql`
        with expired as (
          update gloam_private.verification_requests
          set status = 'expired', updated_at = now()
          where id = ${requestId}::uuid
            and status = 'pending'
            and valid_until <= ${nowUnixSeconds.toString()}::numeric
          returning id, organization_id
        )
        insert into gloam_private.verification_events (
          organization_id, request_id, event_type
        )
        select organization_id, id, 'expired' from expired
      `);
      const [row] = await transaction
        .select()
        .from(verificationRequests)
        .where(
          and(
            eq(verificationRequests.id, requestId),
            eq(verificationRequests.tokenHash, Buffer.from(tokenHash)),
          ),
        )
        .limit(1);
      return row ? { kind: 'found', request: this.toRecord(row) } : { kind: 'unauthorized' };
    });
  }

  async bindClaimKeyByHolderToken(
    requestId: string,
    tokenHash: Uint8Array,
    claimKey: Uint8Array,
    nowUnixSeconds: bigint,
  ): Promise<BindClaimKeyResult> {
    try {
      return await this.database.db.transaction(async (transaction) => {
        await transaction.execute(sql`
          with expired as (
            update gloam_private.verification_requests
            set status = 'expired', updated_at = now()
            where id = ${requestId}::uuid
              and status = 'pending'
              and valid_until <= ${nowUnixSeconds.toString()}::numeric
            returning id, organization_id
          )
          insert into gloam_private.verification_events (
            organization_id, request_id, event_type
          )
          select organization_id, id, 'expired' from expired
        `);
        const selected = await transaction.execute(sql`
          select ${REQUEST_COLUMNS}
          from gloam_private.verification_requests
          where id = ${requestId}::uuid and token_hash = ${Buffer.from(tokenHash)}::bytea
          for update
        `);
        const current = selected.rows[0] as unknown as RawVerificationRow | undefined;
        if (!current) return { kind: 'unauthorized' };
        if (current.status !== 'pending') {
          return { kind: 'not-pending', status: current.status as VerificationStatus };
        }
        if (current.claim_key) {
          return current.claim_key.equals(Buffer.from(claimKey))
            ? { kind: 'bound', request: this.toRecord(this.fromRaw(current)) }
            : { kind: 'claim-key-conflict' };
        }
        const updated = await transaction.execute(sql`
          update gloam_private.verification_requests
          set claim_key = ${Buffer.from(claimKey)}::bytea, updated_at = now()
          where id = ${requestId}::uuid
          returning ${REQUEST_COLUMNS}
        `);
        await transaction.execute(sql`
          insert into gloam_private.verification_events (
            organization_id, request_id, event_type
          ) values (
            ${current.organization_id}::uuid,
            ${requestId}::uuid,
            'claim_key_bound'
          )
        `);
        return {
          kind: 'bound',
          request: this.toRecord(this.fromRaw(this.firstRaw(updated.rows))),
        };
      });
    } catch (error) {
      const wrapped = error as {
        code?: string;
        constraint?: string;
        cause?: { code?: string; constraint?: string };
      };
      const postgresError = wrapped.cause ?? wrapped;
      if (
        postgresError.code === '23505' &&
        postgresError.constraint === 'verification_requests_claim_key_unique_idx'
      ) {
        return { kind: 'claim-key-conflict' };
      }
      throw error;
    }
  }

  async completeByHolderToken(
    requestId: string,
    tokenHash: Uint8Array,
    claim: PublicClaimSnapshot,
    observedState: PublicClaimObservedState,
    verifiedAt: Date,
    nowUnixSeconds: bigint,
  ): Promise<CompleteRequestResult> {
    return this.database.db.transaction(async (transaction) => {
      await transaction.execute(sql`
        with expired as (
          update gloam_private.verification_requests
          set status = 'expired', updated_at = now()
          where id = ${requestId}::uuid
            and status = 'pending'
            and valid_until <= ${nowUnixSeconds.toString()}::numeric
          returning id, organization_id
        )
        insert into gloam_private.verification_events (
          organization_id, request_id, event_type
        )
        select organization_id, id, 'expired' from expired
      `);
      const selected = await transaction.execute(sql`
        select ${REQUEST_COLUMNS}
        from gloam_private.verification_requests
        where id = ${requestId}::uuid and token_hash = ${Buffer.from(tokenHash)}::bytea
        for update
      `);
      const current = selected.rows[0] as unknown as RawVerificationRow | undefined;
      if (!current) return { kind: 'unauthorized' };
      const currentRecord = this.toRecord(this.fromRaw(current));
      if (currentRecord.status === 'verified') {
        return { kind: 'already-verified', request: currentRecord };
      }
      if (currentRecord.status !== 'pending') {
        return { kind: 'not-pending', status: currentRecord.status };
      }
      if (!this.claimMatches(currentRecord, claim)) return { kind: 'claim-not-accepted' };

      const updated = await transaction.execute(sql`
        update gloam_private.verification_requests
        set status = 'verified', verified_at = ${verifiedAt}, updated_at = ${verifiedAt}
        where id = ${requestId}::uuid and status = 'pending'
        returning ${REQUEST_COLUMNS}
      `);
      await transaction.insert(verificationResults).values({
        requestId,
        organizationId: current.organization_id,
        claimKey: Buffer.from(claim.claimKey),
        thresholdMinor: claim.thresholdMinor.toString(),
        credentialType: claim.credentialType,
        providerId: String(claim.providerId),
        validUntil: claim.validUntil.toString(),
        observedNetwork: observedState.network,
        observedContractAddress: observedState.contractAddress,
        observedAt: observedState.observedAt,
        verifiedAt,
      });
      await transaction.insert(verificationEvents).values({
        organizationId: current.organization_id,
        requestId,
        eventType: 'verified',
        createdAt: verifiedAt,
      });
      return {
        kind: 'verified',
        request: this.toRecord(this.fromRaw(this.firstRaw(updated.rows))),
      };
    });
  }

  private claimMatches(record: VerificationRecord, claim: PublicClaimSnapshot): boolean {
    return (
      record.claimKey !== null &&
      Buffer.from(record.claimKey).equals(Buffer.from(claim.claimKey)) &&
      record.thresholdMinor === claim.thresholdMinor &&
      credentialTypeToCode(record.credentialType) === claim.credentialType &&
      record.providerId === claim.providerId &&
      record.validUntil === claim.validUntil
    );
  }

  private firstRaw(rows: unknown[]): RawVerificationRow {
    const row = rows[0] as RawVerificationRow | undefined;
    if (!row) throw new Error('Expected the database write to return one row.');
    return row;
  }

  private fromRaw(row: RawVerificationRow): VerificationRow {
    return {
      id: row.id,
      organizationId: row.organization_id,
      createdBy: row.created_by,
      status: row.status,
      credentialType: Number(row.credential_type),
      thresholdMinor: row.threshold_minor,
      requestScope: row.request_scope,
      tokenHash: row.token_hash,
      claimKey: row.claim_key,
      providerId: row.provider_id,
      validUntil: row.valid_until,
      createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
      updatedAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
      revokedAt: null,
      verifiedAt:
        row.verified_at === null
          ? null
          : row.verified_at instanceof Date
            ? row.verified_at
            : new Date(row.verified_at),
    };
  }

  private toRecord(row: VerificationRow): VerificationRecord {
    if (Number(row.credentialType) !== 1) {
      throw new Error('Unsupported credential type in database.');
    }
    const providerId = Number(row.providerId);
    if (!Number.isSafeInteger(providerId)) throw new Error('Invalid provider ID in database.');
    return {
      id: row.id,
      organizationId: row.organizationId,
      createdBy: row.createdBy,
      status: row.status as VerificationStatus,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      thresholdMinor: BigInt(row.thresholdMinor),
      requestScope: new Uint8Array(row.requestScope),
      tokenHash: new Uint8Array(row.tokenHash),
      claimKey: row.claimKey ? new Uint8Array(row.claimKey) : null,
      providerId,
      validUntil: BigInt(row.validUntil),
      createdAt: row.createdAt,
      verifiedAt: row.verifiedAt,
    };
  }
}
