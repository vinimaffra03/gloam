import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { CredentialsModule } from './modules/credentials/credentials.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { PersistenceModule } from './modules/persistence/persistence.module.js';
import { VerificationModule } from './modules/verification/verification.module.js';
import { ApiExceptionFilter } from './shared/filters/api-exception.filter.js';

@Module({
  imports: [PersistenceModule, AuthModule, CredentialsModule, VerificationModule],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule {}
