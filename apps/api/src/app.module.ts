import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { CredentialsModule } from './modules/credentials/credentials.module.js';
import { DomainExceptionFilter } from './shared/filters/domain-exception.filter.js';

@Module({
  imports: [CredentialsModule],
  providers: [{ provide: APP_FILTER, useClass: DomainExceptionFilter }],
})
export class AppModule {}
