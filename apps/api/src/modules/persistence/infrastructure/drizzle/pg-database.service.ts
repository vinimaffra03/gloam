import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { InvalidConfigurationError } from '../../../../shared/errors/invalid-configuration.error.js';
import { databaseSchema } from './schema.js';

@Injectable()
export class PgDatabaseService implements OnApplicationShutdown {
  private pool: Pool | undefined;
  private database: NodePgDatabase<typeof databaseSchema> | undefined;

  get db(): NodePgDatabase<typeof databaseSchema> {
    if (this.database) return this.database;
    const connectionString = process.env.GLOAM_DATABASE_URL;
    if (!connectionString) {
      throw new InvalidConfigurationError('GLOAM_DATABASE_URL is required for product endpoints.');
    }
    this.pool = new Pool({
      connectionString,
      max: this.parsePoolSize(process.env.GLOAM_DATABASE_POOL_MAX),
      application_name: 'gloam-api',
    });
    this.database = drizzle(this.pool, { schema: databaseSchema });
    return this.database;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
    this.pool = undefined;
    this.database = undefined;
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
