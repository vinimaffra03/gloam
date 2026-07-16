import { Module } from '@nestjs/common';
import { CredentialsController } from './presentation/http/credentials.controller.js';
import { GetIssuerPublicKeyUseCase } from './application/use-cases/get-issuer-public-key.use-case.js';
import { IssueAttestationUseCase } from './application/use-cases/issue-attestation.use-case.js';
import { SIGNER_PORT, type SignerPort } from './application/ports/signer.port.js';
import { SchnorrSignerAdapter } from './infrastructure/crypto/schnorr-signer.adapter.js';

@Module({
  controllers: [CredentialsController],
  providers: [
    {
      provide: SIGNER_PORT,
      useFactory: (): SignerPort => new SchnorrSignerAdapter(process.env.PROVIDER_KEY_FILE),
    },
    {
      provide: IssueAttestationUseCase,
      useFactory: (signer: SignerPort): IssueAttestationUseCase =>
        new IssueAttestationUseCase(signer),
      inject: [SIGNER_PORT],
    },
    {
      provide: GetIssuerPublicKeyUseCase,
      useFactory: (signer: SignerPort): GetIssuerPublicKeyUseCase =>
        new GetIssuerPublicKeyUseCase(signer),
      inject: [SIGNER_PORT],
    },
  ],
  exports: [IssueAttestationUseCase],
})
export class CredentialsModule {}
