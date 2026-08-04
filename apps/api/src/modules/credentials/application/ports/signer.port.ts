export interface IssuerPublicKey {
  readonly providerId: number;
  readonly pk: { readonly x: bigint; readonly y: bigint };
}

export interface SignAttestationCommand {
  readonly incomeMinor: bigint;
  readonly claimKey: string;
  readonly credentialTypeCode: bigint;
  readonly validUntil: bigint;
}

export interface SignedAttestation {
  readonly providerId: number;
  readonly signature: {
    readonly announcement: { readonly x: bigint; readonly y: bigint };
    readonly response: bigint;
  };
}

export interface SignerPort {
  getPublicKey(): Promise<IssuerPublicKey>;
  sign(command: SignAttestationCommand): Promise<SignedAttestation>;
}

export const SIGNER_PORT = Symbol('SignerPort');
