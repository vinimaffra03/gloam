import {
  ClaimKey,
  IncomeMinor,
  IssuerId,
  ValidUntil,
  credentialTypeToCode,
  type CredentialType,
} from '@gloam/domain';
import { UnknownProviderError } from '../errors.js';
import type { SignedAttestation, SignerPort } from '../ports/signer.port.js';

export interface IssueAttestationInput {
  readonly incomeMinor: bigint;
  readonly claimKey: string;
  readonly credentialType: CredentialType;
  readonly validUntil: bigint;
  readonly providerId?: number;
}

export interface IssuedAttestation extends SignedAttestation {
  readonly incomeMinor: bigint;
  readonly claimKey: string;
  readonly credentialType: CredentialType;
  readonly validUntil: bigint;
}

export class IssueAttestationUseCase {
  constructor(private readonly signer: SignerPort) {}

  async execute(input: IssueAttestationInput): Promise<IssuedAttestation> {
    const incomeMinor = IncomeMinor.of(input.incomeMinor).value;
    const claimKey = ClaimKey.fromHex(input.claimKey).toHex();
    const validUntil = ValidUntil.of(input.validUntil).value;
    const credentialTypeCode = BigInt(credentialTypeToCode(input.credentialType));
    const issuer = await this.signer.getPublicKey();
    const requestedId = IssuerId.of(input.providerId ?? issuer.providerId).value;

    if (requestedId !== issuer.providerId) {
      throw new UnknownProviderError(requestedId);
    }

    const signed = await this.signer.sign({
      incomeMinor,
      claimKey,
      credentialTypeCode,
      validUntil,
    });

    return {
      providerId: signed.providerId,
      incomeMinor,
      claimKey,
      credentialType: input.credentialType,
      validUntil,
      signature: signed.signature,
    };
  }
}
