import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { CredentialsController } from '../modules/credentials/presentation/http/credentials.controller.js';
import { ExistingSignerSandboxIssuerAdapter } from '../modules/verification/infrastructure/issuer/existing-signer-sandbox-issuer.adapter.js';
import { MidnightPublicClaimReaderAdapter } from '../modules/verification/infrastructure/midnight/midnight-public-claim-reader.adapter.js';
import { PgVerificationRepository } from '../modules/verification/infrastructure/persistence/pg-verification.repository.js';
import { PublicVerificationController } from '../modules/verification/presentation/http/public-verification.controller.js';
import { VerificationController } from '../modules/verification/presentation/http/verification.controller.js';

describe('Nest application wiring', () => {
  it('injects runtime dependencies when the API is executed through tsx', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();

    for (const provider of [
      module.get(CredentialsController),
      module.get(VerificationController),
      module.get(PublicVerificationController),
      module.get(PgVerificationRepository),
      module.get(ExistingSignerSandboxIssuerAdapter),
    ]) {
      const injectedValues = Object.values(provider as unknown as Record<string, unknown>);
      expect(injectedValues.length).toBeGreaterThan(0);
      expect(injectedValues).not.toContain(undefined);
    }
    expect(module.get(MidnightPublicClaimReaderAdapter)).toBeInstanceOf(
      MidnightPublicClaimReaderAdapter,
    );

    await module.close();
  });
});
