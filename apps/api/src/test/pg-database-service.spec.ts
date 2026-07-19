import { describe, expect, it } from 'vitest';
import { assertSafeProductionDatabaseRole } from '../modules/persistence/infrastructure/drizzle/pg-database.service.js';

describe('PgDatabaseService database user boundary', () => {
  it('rejects superuser, BYPASSRLS, and roles outside the dedicated API group', () => {
    expect(() =>
      assertSafeProductionDatabaseRole({
        currentUser: 'renamed_owner',
        isSuperuser: true,
        bypassesRowLevelSecurity: false,
        isGloamApiMember: true,
      }),
    ).toThrow('must not be a superuser');
    expect(() =>
      assertSafeProductionDatabaseRole({
        currentUser: 'runtime_api',
        isSuperuser: false,
        bypassesRowLevelSecurity: true,
        isGloamApiMember: true,
      }),
    ).toThrow('must not bypass row-level security');
    expect(() =>
      assertSafeProductionDatabaseRole({
        currentUser: 'ordinary_login',
        isSuperuser: false,
        bypassesRowLevelSecurity: false,
        isGloamApiMember: false,
      }),
    ).toThrow('gloam_api');
  });

  it('allows the exact safe API role or a safe login that belongs to it', () => {
    expect(() =>
      assertSafeProductionDatabaseRole({
        currentUser: 'gloam_api',
        isSuperuser: false,
        bypassesRowLevelSecurity: false,
        isGloamApiMember: false,
      }),
    ).not.toThrow();
    expect(() =>
      assertSafeProductionDatabaseRole({
        currentUser: 'gloam_runtime',
        isSuperuser: false,
        bypassesRowLevelSecurity: false,
        isGloamApiMember: true,
      }),
    ).not.toThrow();
  });
});
