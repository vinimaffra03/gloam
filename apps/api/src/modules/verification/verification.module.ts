import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CredentialsModule } from '../credentials/credentials.module.js';
import { PersistenceModule } from '../persistence/persistence.module.js';
import { VerificationApplicationService } from './application/verification-application.service.js';
import {
  PUBLIC_CLAIM_READER,
  type PublicClaimReader,
} from './application/ports/public-claim-reader.port.js';
import {
  RANDOM_SOURCE,
  type RandomSource,
} from './application/ports/random-source.port.js';
import {
  SANDBOX_ATTESTATION_ISSUER,
  type SandboxAttestationIssuer,
} from './application/ports/sandbox-attestation-issuer.port.js';
import { TOKEN_HASHER, type TokenHasher } from './application/ports/token-hasher.port.js';
import {
  VERIFICATION_REPOSITORY,
  type VerificationRepository,
} from './application/ports/verification-repository.port.js';
import { NodeCryptoAdapter } from './infrastructure/crypto/node-crypto.adapter.js';
import { ExistingSignerSandboxIssuerAdapter } from './infrastructure/issuer/existing-signer-sandbox-issuer.adapter.js';
import { MidnightPublicClaimReaderAdapter } from './infrastructure/midnight/midnight-public-claim-reader.adapter.js';
import { PgVerificationRepository } from './infrastructure/persistence/pg-verification.repository.js';
import { PublicVerificationController } from './presentation/http/public-verification.controller.js';
import { VerificationController } from './presentation/http/verification.controller.js';

export function isSandboxIssuerEnabled(environment: NodeJS.ProcessEnv): boolean {
  const localRuntime =
    environment.NODE_ENV === 'development' || environment.NODE_ENV === 'test';
  return localRuntime && environment.GLOAM_SANDBOX_ISSUER_ENABLED === 'true';
}

@Module({
  imports: [AuthModule, CredentialsModule, PersistenceModule],
  controllers: [VerificationController, PublicVerificationController],
  providers: [
    PgVerificationRepository,
    { provide: VERIFICATION_REPOSITORY, useExisting: PgVerificationRepository },
    { provide: RANDOM_SOURCE, useFactory: (): RandomSource => new NodeCryptoAdapter() },
    { provide: TOKEN_HASHER, useFactory: (): TokenHasher => new NodeCryptoAdapter() },
    ExistingSignerSandboxIssuerAdapter,
    { provide: SANDBOX_ATTESTATION_ISSUER, useExisting: ExistingSignerSandboxIssuerAdapter },
    MidnightPublicClaimReaderAdapter,
    { provide: PUBLIC_CLAIM_READER, useExisting: MidnightPublicClaimReaderAdapter },
    {
      provide: VerificationApplicationService,
      useFactory: (
        repository: VerificationRepository,
        random: RandomSource,
        tokenHasher: TokenHasher,
        issuer: SandboxAttestationIssuer,
        publicClaimReader: PublicClaimReader,
      ): VerificationApplicationService =>
        new VerificationApplicationService(repository, random, tokenHasher, issuer, publicClaimReader, {
          now: () => new Date(),
          requestTtlSeconds: Number(process.env.GLOAM_REQUEST_TTL_SECONDS ?? 604800),
          providerId: 1,
          holderBaseUrl:
            process.env.GLOAM_HOLDER_BASE_URL ??
            process.env.GLOAM_WEB_ORIGIN ??
            'http://127.0.0.1:3113',
          sandboxIncomeMinor: 850000n,
          sandboxIssuerEnabled: isSandboxIssuerEnabled(process.env),
        }),
      inject: [
        VERIFICATION_REPOSITORY,
        RANDOM_SOURCE,
        TOKEN_HASHER,
        SANDBOX_ATTESTATION_ISSUER,
        PUBLIC_CLAIM_READER,
      ],
    },
  ],
})
export class VerificationModule {}
