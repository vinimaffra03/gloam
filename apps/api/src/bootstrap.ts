import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { assertSupportedRuntimeEnvironment } from './shared/runtime/runtime-environment.js';

export async function bootstrapApi(environment: NodeJS.ProcessEnv = process.env): Promise<void> {
  assertSupportedRuntimeEnvironment(environment);
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: environment.GLOAM_WEB_ORIGIN ?? 'http://127.0.0.1:3113',
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  const port = Number(environment.API_PORT ?? 3001);
  await app.listen(port);
  console.log(`gloam issuer API listening on http://localhost:${port}`);
}
