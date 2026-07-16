import type { AttestationResponse, CredentialType } from '@gloam/domain';

export interface SandboxAttestationCommand {
  readonly providerId: number;
  readonly incomeMinor: bigint;
  readonly claimKey: string;
  readonly credentialType: CredentialType;
  readonly validUntil: bigint;
}

export interface SandboxAttestationIssuer {
  issue(command: SandboxAttestationCommand): Promise<{
    readonly providerId: number;
    readonly incomeMinor: bigint;
    readonly claimKey: string;
    readonly credentialType: CredentialType;
    readonly validUntil: bigint;
    readonly signature: {
      readonly announcement: { readonly x: bigint; readonly y: bigint };
      readonly response: bigint;
    };
  }>;
}

export type SandboxAttestationResponse = AttestationResponse;
export const SANDBOX_ATTESTATION_ISSUER = Symbol('SandboxAttestationIssuer');
