import { deriveClaimIdentity, hexToBytes32, type GloamPrivateState } from '@gloam/contract';
import { credentialTypeToCode, type AttestationResponse } from '@gloam/domain';

export function deriveHolderClaimKey(userSecret: Uint8Array, requestScope: string): string {
  return deriveClaimIdentity(userSecret, hexToBytes32(requestScope)).claimKeyHex;
}

export function createHolderPrivateState(
  userSecret: Uint8Array,
  attestation: AttestationResponse,
): GloamPrivateState {
  return {
    incomeMinor: BigInt(attestation.incomeMinor),
    credentialType: BigInt(credentialTypeToCode(attestation.credentialType)),
    validUntil: BigInt(attestation.validUntil),
    attestationProviderId: BigInt(attestation.providerId),
    attestationSignature: {
      announcement: {
        x: BigInt(attestation.signature.announcement.x),
        y: BigInt(attestation.signature.announcement.y),
      },
      response: BigInt(attestation.signature.response),
    },
    userSecretKey: userSecret,
  };
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function assertAttestationMatches(
  request: {
    credentialType: string;
    providerId: number;
    validUntil: string;
    claimKey: string | null;
  },
  attestation: AttestationResponse,
  expectedClaimKey: string,
): void {
  if (
    attestation.claimKey !== expectedClaimKey
    || attestation.credentialType !== request.credentialType
    || attestation.providerId !== request.providerId
    || attestation.validUntil !== request.validUntil
    || (request.claimKey !== null && request.claimKey !== expectedClaimKey)
  ) {
    throw new Error('The sandbox attestation does not match this verification request.');
  }
}
