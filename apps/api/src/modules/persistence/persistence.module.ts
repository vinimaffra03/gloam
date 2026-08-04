import { Global, Module } from '@nestjs/common';
import { PgDatabaseService } from './infrastructure/drizzle/pg-database.service.js';

@Global()
@Module({
  providers: [PgDatabaseService],
  exports: [PgDatabaseService],
})
export class PersistenceModule {}
