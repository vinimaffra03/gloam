import { Inject, Injectable } from '@nestjs/common';
import { IssueAttestationUseCase } from '../../../credentials/application/use-cases/issue-attestation.use-case.js';
import type {
  SandboxAttestationCommand,
  SandboxAttestationIssuer,
} from '../../application/ports/sandbox-attestation-issuer.port.js';

@Injectable()
export class ExistingSignerSandboxIssuerAdapter implements SandboxAttestationIssuer {
  constructor(
    @Inject(IssueAttestationUseCase)
    private readonly issueAttestation: IssueAttestationUseCase,
  ) {}

  issue(command: SandboxAttestationCommand) {
    return this.issueAttestation.execute(command);
  }
}
