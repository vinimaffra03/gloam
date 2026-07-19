import { randomUUID } from 'node:crypto';
import { CredentialType } from '@gloam/domain';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PgDatabaseService } from '../modules/persistence/infrastructure/drizzle/pg-database.service.js';
import type { VerificationRecord } from '../modules/verification/application/ports/verification-repository.port.js';
import type { PublicClaimSnapshot } from '../modules/verification/application/ports/public-claim-reader.port.js';
import { PgVerificationRepository } from '../modules/verification/infrastructure/persistence/pg-verification.repository.js';

const databaseUrl = process.env.GLOAM_DATABASE_URL;
const describeDatabase = databaseUrl ? describe : describe.skip;
const OBSERVED_STATE = {
  network: 'undeployed',
  contractAddress: 'contract-address',
  observedAt: new Date('2026-07-16T12:04:59.000Z'),
};

describeDatabase('PgVerificationRepository integration', () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const database = new PgDatabaseService();
  const repository = new PgVerificationRepository(database);
  const userA = randomUUID();
  const userB = randomUUID();
  const organizationA = randomUUID();
  const organizationB = randomUUID();
  let sequence = 0;

  beforeAll(async () => {
    await createAuthUser(pool, userA, `operator-a-${userA}@gloam.local`);
    await createAuthUser(pool, userB, `operator-b-${userB}@gloam.local`);
    await pool.query(
      `insert into gloam_private.organizations (id, name) values ($1, 'Pilot A'), ($2, 'Pilot B')`,
      [organizationA, organizationB],
    );
    await pool.query(
      `insert into gloam_private.organization_members (organization_id, user_id)
       values ($1, $2), ($3, $4)`,
      [organizationA, userA, organizationB, userB],
    );
  });

  beforeEach(async () => {
    await pool.query(`delete from gloam_private.verification_requests where organization_id in ($1, $2)`, [
      organizationA,
      organizationB,
    ]);
  });

  afterAll(async () => {
    await pool.query(`delete from gloam_private.organizations where id in ($1, $2)`, [
      organizationA,
      organizationB,
    ]);
    await pool.query(`delete from auth.users where id in ($1, $2)`, [userA, userB]);
    await database.onApplicationShutdown();
    await pool.end();
  });

  it('keeps the schema private, constrained, and protected by RLS', async () => {
    const security = await pool.query<{
      table_name: string;
      row_security: boolean;
      anon_usage: boolean;
      authenticated_usage: boolean;
    }>(`
      select
        c.relname as table_name,
        c.relrowsecurity as row_security,
        has_schema_privilege('anon', 'gloam_private', 'usage') as anon_usage,
        has_schema_privilege('authenticated', 'gloam_private', 'usage') as authenticated_usage
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'gloam_private' and c.relkind = 'r'
    `);
    expect(security.rows).toHaveLength(5);
    expect(security.rows.every((row) => row.row_security)).toBe(true);
    expect(security.rows.every((row) => !row.anon_usage && !row.authenticated_usage)).toBe(true);

    const invalid = makeRecord({ requestScope: new Uint8Array(31) });
    try {
      await repository.create(invalid);
      throw new Error('Expected the bytea length constraint to reject the request.');
    } catch (error) {
      expect((error as { cause?: { code?: string } }).cause?.code).toBe('23514');
    }
  });

  it('provisions a least-privileged API role and requires verification provenance', async () => {
    const role = await pool.query<{
      rolsuper: boolean;
      rolbypassrls: boolean;
      rolcanlogin: boolean;
    }>(`
      select rolsuper, rolbypassrls, rolcanlogin
      from pg_roles
      where rolname = 'gloam_api'
    `);
    expect(role.rows).toEqual([
      { rolsuper: false, rolbypassrls: false, rolcanlogin: false },
    ]);

    const privileges = await pool.query<{
      private_schema_usage: boolean;
      requests_select: boolean;
      requests_insert: boolean;
      requests_update: boolean;
      requests_delete: boolean;
      sessions_id_select: boolean;
      sessions_user_id_select: boolean;
      sessions_user_agent_select: boolean;
    }>(`
      select
        has_schema_privilege('gloam_api', 'gloam_private', 'usage') as private_schema_usage,
        has_table_privilege('gloam_api', 'gloam_private.verification_requests', 'select') as requests_select,
        has_table_privilege('gloam_api', 'gloam_private.verification_requests', 'insert') as requests_insert,
        has_table_privilege('gloam_api', 'gloam_private.verification_requests', 'update') as requests_update,
        has_table_privilege('gloam_api', 'gloam_private.verification_requests', 'delete') as requests_delete,
        has_column_privilege('gloam_api', 'auth.sessions', 'id', 'select') as sessions_id_select,
        has_column_privilege('gloam_api', 'auth.sessions', 'user_id', 'select') as sessions_user_id_select,
        has_column_privilege('gloam_api', 'auth.sessions', 'user_agent', 'select') as sessions_user_agent_select
    `);
    expect(privileges.rows[0]).toEqual({
      private_schema_usage: true,
      requests_select: true,
      requests_insert: true,
      requests_update: true,
      requests_delete: false,
      sessions_id_select: true,
      sessions_user_id_select: true,
      sessions_user_agent_select: false,
    });

    const boundaries = await pool.query<{
      table_name: string;
      force_row_level_security: boolean;
      policy_count: string;
    }>(`
      select
        c.relname as table_name,
        c.relforcerowsecurity as force_row_level_security,
        (select count(*) from pg_policy policy where policy.polrelid = c.oid)::text as policy_count
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'gloam_private' and c.relkind = 'r'
      order by c.relname
    `);
    expect(boundaries.rows).toHaveLength(5);
    expect(
      boundaries.rows.every(
        (row) => row.force_row_level_security && Number(row.policy_count) > 0,
      ),
    ).toBe(true);

    const provenance = await pool.query<{ column_name: string; is_nullable: string }>(`
      select column_name, is_nullable
      from information_schema.columns
      where table_schema = 'gloam_private'
        and table_name = 'verification_results'
        and column_name in ('observed_network', 'observed_contract_address', 'observed_at')
      order by column_name
    `);
    expect(provenance.rows).toHaveLength(3);
    expect(provenance.rows.every((column) => column.is_nullable === 'NO')).toBe(true);
  });

  it('validates the active production role instead of trusting the connection username', async () => {
    const previousNodeEnvironment = process.env.NODE_ENV;
    const previousDatabaseUrl = process.env.GLOAM_DATABASE_URL;
    const unsafeDatabase = new PgDatabaseService();
    let safeDatabase: PgDatabaseService | undefined;

    try {
      process.env.NODE_ENV = 'production';
      process.env.GLOAM_DATABASE_URL = databaseUrl;
      await expect(unsafeDatabase.onModuleInit()).rejects.toThrow(/must not/);
      await unsafeDatabase.onApplicationShutdown();

      await pool.query(`grant gloam_api to postgres`);
      process.env.GLOAM_DATABASE_URL = `${databaseUrl}?options=${encodeURIComponent('-c role=gloam_api')}`;
      safeDatabase = new PgDatabaseService();
      await expect(safeDatabase.onModuleInit()).resolves.toBeUndefined();
      await expect(
        safeDatabase.db.execute(sql`select count(*)::text as count from gloam_private.organizations`),
      ).resolves.toMatchObject({ rows: expect.any(Array) });
    } finally {
      await unsafeDatabase.onApplicationShutdown();
      await safeDatabase?.onApplicationShutdown();
      await pool.query(`revoke gloam_api from postgres`);
      if (previousNodeEnvironment === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnvironment;
      if (previousDatabaseUrl === undefined) delete process.env.GLOAM_DATABASE_URL;
      else process.env.GLOAM_DATABASE_URL = previousDatabaseUrl;
    }
  });

  it('stores only the token hash and enforces organization isolation', async () => {
    const created = await repository.create(makeRecord());
    const stored = await pool.query<{ token_hash: Buffer }>(
      `select token_hash from gloam_private.verification_requests where id = $1`,
      [created.id],
    );
    expect(new Uint8Array(stored.rows[0]?.token_hash ?? [])).toEqual(created.tokenHash);

    const columns = await pool.query<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'gloam_private' and table_name = 'verification_requests'
    `);
    expect(columns.rows.map((row) => row.column_name)).not.toEqual(
      expect.arrayContaining(['holder_token', 'income_minor', 'attestation', 'signature']),
    );
    await expect(
      repository.findByOrganization(organizationB, created.id, 1_800_000_000n),
    ).resolves.toBeUndefined();
  });

  it('expires before reads and allows only a pending request to revoke', async () => {
    const expired = await repository.create(makeRecord({ validUntil: 1_700_000_000n }));
    const loaded = await repository.findByOrganization(
      organizationA,
      expired.id,
      1_800_000_000n,
    );
    expect(loaded?.status).toBe('expired');
    await expect(
      repository.revoke(organizationA, expired.id, userA, 1_800_000_000n),
    ).resolves.toMatchObject({ kind: 'not-pending', status: 'expired' });

    const pending = await repository.create(makeRecord({ validUntil: 1_900_000_000n }));
    await expect(
      repository.revoke(organizationA, pending.id, userA, 1_800_000_000n),
    ).resolves.toMatchObject({ kind: 'revoked', request: { status: 'revoked' } });
    await expect(
      repository.revoke(organizationA, pending.id, userA, 1_800_000_000n),
    ).resolves.toMatchObject({ kind: 'not-pending', status: 'revoked' });
  });

  it('binds one claim key atomically and makes same-key retries idempotent', async () => {
    const created = await repository.create(makeRecord());
    const firstKey = new Uint8Array(32).fill(0x71);
    const secondKey = new Uint8Array(32).fill(0x72);
    const raced = await Promise.all([
      repository.bindClaimKeyByHolderToken(created.id, created.tokenHash, firstKey, 1_800_000_000n),
      repository.bindClaimKeyByHolderToken(created.id, created.tokenHash, secondKey, 1_800_000_000n),
    ]);
    expect(raced.map((result) => result.kind).sort()).toEqual(['bound', 'claim-key-conflict']);
    const winner = raced.find((result) => result.kind === 'bound');
    if (!winner || winner.kind !== 'bound' || !winner.request.claimKey) {
      throw new Error('Expected one claim key winner.');
    }
    await expect(
      repository.bindClaimKeyByHolderToken(
        created.id,
        created.tokenHash,
        winner.request.claimKey,
        1_800_000_000n,
      ),
    ).resolves.toMatchObject({ kind: 'bound' });
  });

  it('does not distinguish a wrong token from a missing request', async () => {
    const created = await repository.create(makeRecord());
    const wrongHash = new Uint8Array(32).fill(0xff);
    await expect(
      repository.findPublicByHolderToken(created.id, wrongHash, 1_800_000_000n),
    ).resolves.toEqual({ kind: 'unauthorized' });
    await expect(
      repository.findPublicByHolderToken(randomUUID(), wrongHash, 1_800_000_000n),
    ).resolves.toEqual({ kind: 'unauthorized' });
  });

  it('finalizes an exact claim atomically and keeps retries idempotent', async () => {
    const claimKey = new Uint8Array(32).fill(0x81);
    const created = await repository.create(makeRecord());
    await repository.bindClaimKeyByHolderToken(
      created.id,
      created.tokenHash,
      claimKey,
      1_800_000_000n,
    );
    const verifiedAt = new Date('2026-07-16T12:05:00.000Z');

    await expect(
      repository.completeByHolderToken(
        created.id,
        created.tokenHash,
        publicClaim(created, claimKey),
        OBSERVED_STATE,
        verifiedAt,
        1_800_000_000n,
      ),
    ).resolves.toMatchObject({
      kind: 'verified',
      request: { status: 'verified', verifiedAt },
    });
    await expect(
      repository.completeByHolderToken(
        created.id,
        created.tokenHash,
        publicClaim(created, claimKey),
        OBSERVED_STATE,
        new Date('2026-07-16T12:06:00.000Z'),
        1_800_000_000n,
      ),
    ).resolves.toMatchObject({
      kind: 'already-verified',
      request: { verifiedAt },
    });

    const persisted = await pool.query<{
      results: string;
      verified_events: string;
      income_columns: string;
      observed_network: string;
      observed_contract_address: string;
      observed_at: Date;
    }>(
      `select
        (select count(*) from gloam_private.verification_results where request_id = $1)::text as results,
        (select count(*) from gloam_private.verification_events
          where request_id = $1 and event_type = 'verified')::text as verified_events,
        (select count(*) from information_schema.columns
          where table_schema = 'gloam_private'
            and table_name = 'verification_results'
            and column_name in ('income_minor', 'attestation', 'signature', 'holder_secret', 'holder_token'))::text
          as income_columns,
        (select observed_network from gloam_private.verification_results
          where request_id = $1) as observed_network,
        (select observed_contract_address from gloam_private.verification_results
          where request_id = $1) as observed_contract_address,
        (select observed_at from gloam_private.verification_results
          where request_id = $1) as observed_at`,
      [created.id],
    );
    expect(persisted.rows[0]).toEqual({
      results: '1',
      verified_events: '1',
      income_columns: '0',
      observed_network: OBSERVED_STATE.network,
      observed_contract_address: OBSERVED_STATE.contractAddress,
      observed_at: OBSERVED_STATE.observedAt,
    });
  });

  it('rejects stale metadata and wrong holder tokens without persisting a result', async () => {
    const claimKey = new Uint8Array(32).fill(0x82);
    const created = await repository.create(makeRecord());
    await repository.bindClaimKeyByHolderToken(
      created.id,
      created.tokenHash,
      claimKey,
      1_800_000_000n,
    );
    const mismatch = { ...publicClaim(created, claimKey), thresholdMinor: 599999n };

    await expect(
      repository.completeByHolderToken(
        created.id,
        created.tokenHash,
        mismatch,
        OBSERVED_STATE,
        new Date(),
        1_800_000_000n,
      ),
    ).resolves.toEqual({ kind: 'claim-not-accepted' });
    await expect(
      repository.completeByHolderToken(
        created.id,
        new Uint8Array(32).fill(0xff),
        publicClaim(created, claimKey),
        OBSERVED_STATE,
        new Date(),
        1_800_000_000n,
      ),
    ).resolves.toEqual({ kind: 'unauthorized' });

    const result = await pool.query(
      `select 1 from gloam_private.verification_results where request_id = $1`,
      [created.id],
    );
    expect(result.rowCount).toBe(0);
  });

  it('allows only one terminal winner between revoke and completion', async () => {
    const claimKey = new Uint8Array(32).fill(0x83);
    const created = await repository.create(makeRecord());
    await repository.bindClaimKeyByHolderToken(
      created.id,
      created.tokenHash,
      claimKey,
      1_800_000_000n,
    );

    const [revoked, completed] = await Promise.all([
      repository.revoke(organizationA, created.id, userA, 1_800_000_000n),
      repository.completeByHolderToken(
        created.id,
        created.tokenHash,
        publicClaim(created, claimKey),
        OBSERVED_STATE,
        new Date('2026-07-16T12:05:00.000Z'),
        1_800_000_000n,
      ),
    ]);
    const winners = [revoked.kind === 'revoked', completed.kind === 'verified'].filter(Boolean);
    expect(winners).toHaveLength(1);

    const terminal = await pool.query<{ status: string; terminal_events: string }>(
      `select request.status,
        (select count(*) from gloam_private.verification_events event
          where event.request_id = request.id
            and event.event_type in ('revoked', 'verified'))::text as terminal_events
       from gloam_private.verification_requests request where request.id = $1`,
      [created.id],
    );
    expect(['revoked', 'verified']).toContain(terminal.rows[0]?.status);
    expect(terminal.rows[0]?.terminal_events).toBe('1');
  });

  it('rolls back request, observed result, and event when finalization cannot commit atomically', async () => {
    const claimKey = new Uint8Array(32).fill(0x84);
    const created = await repository.create(makeRecord());
    await repository.bindClaimKeyByHolderToken(
      created.id,
      created.tokenHash,
      claimKey,
      1_800_000_000n,
    );
    const constraint = 'verification_events_test_reject_verified';
    await pool.query(`alter table gloam_private.verification_events
      add constraint ${constraint}
      check (request_id <> '${created.id}'::uuid or event_type <> 'verified')`);

    try {
      await expect(
        repository.completeByHolderToken(
          created.id,
          created.tokenHash,
          publicClaim(created, claimKey),
          OBSERVED_STATE,
          new Date('2026-07-16T12:05:00.000Z'),
          1_800_000_000n,
        ),
      ).rejects.toBeDefined();

      const persisted = await pool.query<{
        status: string;
        results: string;
        verified_events: string;
      }>(
        `select request.status,
          (select count(*) from gloam_private.verification_results result
            where result.request_id = request.id)::text as results,
          (select count(*) from gloam_private.verification_events event
            where event.request_id = request.id and event.event_type = 'verified')::text
            as verified_events
         from gloam_private.verification_requests request where request.id = $1`,
        [created.id],
      );
      expect(persisted.rows[0]).toEqual({
        status: 'pending',
        results: '0',
        verified_events: '0',
      });
    } finally {
      await pool.query(
        `alter table gloam_private.verification_events drop constraint if exists ${constraint}`,
      );
    }
  });

  function makeRecord(overrides: Partial<VerificationRecord> = {}): VerificationRecord {
    sequence += 1;
    return {
      id: randomUUID(),
      organizationId: organizationA,
      createdBy: userA,
      status: 'pending',
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      thresholdMinor: 600000n,
      requestScope: new Uint8Array(32).fill(sequence),
      tokenHash: new Uint8Array(32).fill(sequence + 100),
      claimKey: null,
      providerId: 1,
      validUntil: 1_900_000_000n,
      createdAt: new Date('2026-07-16T12:00:00.000Z'),
      verifiedAt: null,
      ...overrides,
    };
  }

  function publicClaim(record: VerificationRecord, claimKey: Uint8Array): PublicClaimSnapshot {
    return {
      claimKey,
      thresholdMinor: record.thresholdMinor,
      credentialType: 1,
      validUntil: record.validUntil,
      providerId: record.providerId,
    };
  }
});

async function createAuthUser(pool: Pool, id: string, email: string): Promise<void> {
  await pool.query(
    `insert into auth.users (
       instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
       confirmation_token, email_change, email_change_token_new, recovery_token
     ) values (
       '00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, '', now(),
       '{}', '{}', now(), now(), '', '', '', ''
     )`,
    [id, email],
  );
}
