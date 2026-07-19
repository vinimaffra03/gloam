import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PgDatabaseService } from '../../../persistence/infrastructure/drizzle/pg-database.service.js';
import { InvalidAuthTokenError } from '../../application/errors.js';
import type { AuthSessionLiveness } from '../../application/ports/auth-session-liveness.port.js';

@Injectable()
export class PgSupabaseSessionLivenessAdapter implements AuthSessionLiveness {
  constructor(@Inject(PgDatabaseService) private readonly database: PgDatabaseService) {}

  async requireActiveSession(userId: string, sessionId: string): Promise<void> {
    const result = await this.database.db.execute(sql`
      select 1 as active
      from auth.sessions
      where id = ${sessionId}::uuid and user_id = ${userId}::uuid
      limit 1
    `);
    if (result.rows.length !== 1) throw new InvalidAuthTokenError();
  }
}
