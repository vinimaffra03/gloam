import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { InvalidConfigurationError } from '../../../../shared/errors/invalid-configuration.error.js';
import { databaseSchema } from './schema.js';

export interface DatabaseRoleAttributes {
  readonly currentUser: string;
  readonly isSuperuser: boolean;
  readonly bypassesRowLevelSecurity: boolean;
  readonly isGloamApiMember: boolean;
}

export function assertSafeProductionDatabaseRole(role: DatabaseRoleAttributes): void {
  if (role.isSuperuser) {
    throw new InvalidConfigurationError(
      `Production database role "${role.currentUser}" must not be a superuser.`,
    );
  }
  if (role.bypassesRowLevelSecurity) {
    throw new InvalidConfigurationError(
      `Production database role "${role.currentUser}" must not bypass row-level security.`,
    );
  }
  if (role.currentUser !== 'gloam_api' && !role.isGloamApiMember) {
    throw new InvalidConfigurationError(
      `Production database role "${role.currentUser}" must be gloam_api or a member of gloam_api.`,
    );
  }
}

@Injectable()
export class PgDatabaseService implements OnModuleInit, OnApplicationShutdown {
  private pool: Pool | undefined;
  private database: NodePgDatabase<typeof databaseSchema> | undefined;
  private productionRoleValidated = false;

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV !== 'production') return;
    const result = await this.getPool().query<{
      current_user: string;
      is_superuser: boolean;
      bypasses_row_level_security: boolean;
      is_gloam_api_member: boolean;
    }>(`
      select
        current_user,
        role.rolsuper as is_superuser,
        role.rolbypassrls as bypasses_row_level_security,
        pg_has_role(current_user, 'gloam_api', 'member') as is_gloam_api_member
      from pg_roles role
      where role.rolname = current_user
    `);
    const role = result.rows[0];
    if (!role) {
      throw new InvalidConfigurationError(
        'The active production database role could not be inspected.',
      );
    }
    assertSafeProductionDatabaseRole({
      currentUser: role.current_user,
      isSuperuser: role.is_superuser,
      bypassesRowLevelSecurity: role.bypasses_row_level_security,
      isGloamApiMember: role.is_gloam_api_member,
    });
    this.productionRoleValidated = true;
  }

  get db(): NodePgDatabase<typeof databaseSchema> {
    if (this.database) return this.database;
    if (process.env.NODE_ENV === 'production' && !this.productionRoleValidated) {
      throw new InvalidConfigurationError(
        'The production database role must be validated before serving requests.',
      );
    }
    this.database = drizzle(this.getPool(), { schema: databaseSchema });
    return this.database;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
    this.pool = undefined;
    this.database = undefined;
    this.productionRoleValidated = false;
  }

  private getPool(): Pool {
    if (this.pool) return this.pool;
    const connectionString = process.env.GLOAM_DATABASE_URL;
    if (!connectionString) {
      throw new InvalidConfigurationError('GLOAM_DATABASE_URL is required for product endpoints.');
    }
    this.pool = new Pool({
      connectionString,
      max: this.parsePoolSize(process.env.GLOAM_DATABASE_POOL_MAX),
      application_name: 'gloam-api',
    });
    return this.pool;
  }

  private parsePoolSize(value: string | undefined): number {
    if (value === undefined) return 10;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 100) {
      throw new InvalidConfigurationError('GLOAM_DATABASE_POOL_MAX must be between 1 and 100.');
    }
    return parsed;
  }
}
