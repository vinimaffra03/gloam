import { IssuerId } from '@gloam/domain';
import type { AttestationResponse } from '@gloam/domain';
import type { SignerPort } from '../ports/signer.port.js';
import { UnknownProviderError } from '../errors.js';

export interface IssueAttestationInput {
  income: bigint;
  holderKeyHash: bigint;
  providerId?: number;
}

/**
 * Issues an attestation: the issuer signs [income, holderKeyHash]. The income
 * itself is never persisted or returned — only the signature. The holder later
 * feeds this signature as a private witness into the proof circuit.
 */
export class IssueAttestationUseCase {
  constructor(private readonly signer: SignerPort) {}

  execute(input: IssueAttestationInput): AttestationResponse {
    const issuer = this.signer.getPublicKey();
    const requestedId = input.providerId ?? issuer.providerId;

    // Validate the id is a legal Uint<16> (throws InvalidIssuerIdError otherwise).
    IssuerId.of(requestedId);

    // This service only holds one signing key.
    if (requestedId !== issuer.providerId) {
      throw new UnknownProviderError(requestedId);
    }

    const attested = this.signer.sign(input.income, input.holderKeyHash);
    return {
      providerId: attested.providerId,
      signature: {
        announcement: {
          x: attested.signature.announcement.x.toString(),
          y: attested.signature.announcement.y.toString(),
        },
        response: attested.signature.response.toString(),
      },
    };
  }
}
