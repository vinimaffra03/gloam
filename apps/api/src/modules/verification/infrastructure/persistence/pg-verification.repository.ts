import { CredentialType, type VerificationStatus } from '@gloam/domain';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PgDatabaseService } from '../../../persistence/infrastructure/drizzle/pg-database.service.js';
import type {
  BindClaimKeyResult,
  Membership,
  PublicRequestResult,
  RevokeRequestResult,
  VerificationRecord,
  VerificationRepository,
} from '../../application/ports/verification-repository.port.js';

interface MembershipRow {
  readonly user_id: string;
  readonly organization_id: string;
  readonly organization_name: string;
  readonly role: string;
}

interface VerificationRow {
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
}

const REQUEST_COLUMNS = sql.raw(`
  id, organization_id, created_by, status, credential_type,
  threshold_minor, request_scope, token_hash, claim_key,
  provider_id, valid_until, created_at
`);

@Injectable()
export class PgVerificationRepository implements VerificationRepository {
  constructor(@Inject(PgDatabaseService) private readonly database: PgDatabaseService) {}

  async findMembershipsByUserId(userId: string): Promise<Membership[]> {
    const result = await this.database.db.execute(sql`
      select
        member.user_id,
        member.organization_id,
        organization.name as organization_name,
        member.role
      from gloam_private.organization_members member
      join gloam_private.organizations organization on organization.id = member.organization_id
      where member.user_id = ${userId}::uuid
      order by member.created_at asc
      limit 2
    `);
    return (result.rows as unknown as MembershipRow[]).map((row) => ({
      userId: row.user_id,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      role: row.role as 'operator',
    }));
  }

  async create(record: VerificationRecord): Promise<VerificationRecord> {
    return this.database.db.transaction(async (transaction) => {
      const result = await transaction.execute(sql`
        insert into gloam_private.verification_requests (
          id, organization_id, created_by, credential_type, threshold_minor,
          request_scope, token_hash, claim_key, provider_id, valid_until,
          status, created_at, updated_at
        ) values (
          ${record.id}::uuid,
          ${record.organizationId}::uuid,
          ${record.createdBy}::uuid,
          1,
          ${record.thresholdMinor.toString()}::numeric,
          ${Buffer.from(record.requestScope)}::bytea,
          ${Buffer.from(record.tokenHash)}::bytea,
          null,
          ${record.providerId}::numeric,
          ${record.validUntil.toString()}::numeric,
          'pending',
          ${record.createdAt},
          ${record.createdAt}
        )
        returning ${REQUEST_COLUMNS}
      `);
      const row = this.firstRow(result.rows);
      await transaction.execute(sql`
        insert into gloam_private.verification_events (
          organization_id, request_id, actor_user_id, event_type, created_at
        ) values (
          ${record.organizationId}::uuid,
          ${record.id}::uuid,
          ${record.createdBy}::uuid,
          'created',
          ${record.createdAt}
        )
      `);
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
      const result = await transaction.execute(sql`
        select ${REQUEST_COLUMNS}
        from gloam_private.verification_requests
        where organization_id = ${organizationId}::uuid
        order by created_at desc
        limit 50
      `);
      return (result.rows as unknown as VerificationRow[]).map((row) => this.toRecord(row));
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
      const result = await transaction.execute(sql`
        select ${REQUEST_COLUMNS}
        from gloam_private.verification_requests
        where id = ${requestId}::uuid and organization_id = ${organizationId}::uuid
      `);
      const row = result.rows[0] as unknown as VerificationRow | undefined;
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
      const current = selected.rows[0] as unknown as VerificationRow | undefined;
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
      return { kind: 'revoked', request: this.toRecord(this.firstRow(updated.rows)) };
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
      const result = await transaction.execute(sql`
        select ${REQUEST_COLUMNS}
        from gloam_private.verification_requests
        where id = ${requestId}::uuid and token_hash = ${Buffer.from(tokenHash)}::bytea
      `);
      const row = result.rows[0] as unknown as VerificationRow | undefined;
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
        const current = selected.rows[0] as unknown as VerificationRow | undefined;
        if (!current) return { kind: 'unauthorized' };
        if (current.status !== 'pending') {
          return { kind: 'not-pending', status: current.status as VerificationStatus };
        }
        if (current.claim_key) {
          return current.claim_key.equals(Buffer.from(claimKey))
            ? { kind: 'bound', request: this.toRecord(current) }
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
        return { kind: 'bound', request: this.toRecord(this.firstRow(updated.rows)) };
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

  private firstRow(rows: unknown[]): VerificationRow {
    const row = rows[0] as VerificationRow | undefined;
    if (!row) throw new Error('Expected the database write to return one row.');
    return row;
  }

  private toRecord(row: VerificationRow): VerificationRecord {
    if (Number(row.credential_type) !== 1) {
      throw new Error('Unsupported credential type in database.');
    }
    const providerId = Number(row.provider_id);
    if (!Number.isSafeInteger(providerId)) throw new Error('Invalid provider ID in database.');
    return {
      id: row.id,
      organizationId: row.organization_id,
      createdBy: row.created_by,
      status: row.status as VerificationStatus,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      thresholdMinor: BigInt(row.threshold_minor),
      requestScope: new Uint8Array(row.request_scope),
      tokenHash: new Uint8Array(row.token_hash),
      claimKey: row.claim_key ? new Uint8Array(row.claim_key) : null,
      providerId,
      validUntil: BigInt(row.valid_until),
      createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    };
  }
}
