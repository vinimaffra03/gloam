import type { IssuerPublicKey, SignerPort } from '../ports/signer.port.js';

export class GetIssuerPublicKeyUseCase {
  constructor(private readonly signer: SignerPort) {}

  execute(): Promise<IssuerPublicKey> {
    return this.signer.getPublicKey();
  }
}
