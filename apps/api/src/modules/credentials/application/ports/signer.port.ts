// Port (interface) the application depends on — implemented in infrastructure.
// The API is the ISSUER: it SIGNS attestations. It never generates ZK proofs
// (that happens client-side, in the holder's wallet + proof server).

export interface IssuerPublicKey {
  providerId: number;
  pk: { x: bigint; y: bigint };
}

export interface SignedAttestation {
  providerId: number;
  signature: {
    announcement: { x: bigint; y: bigint };
    response: bigint;
  };
}

export interface SignerPort {
  /** The issuer's registered Jubjub public key. */
  getPublicKey(): IssuerPublicKey;
  /** Schnorr-sign the 2-field message [income, holderKeyHash]. */
  sign(income: bigint, holderKeyHash: bigint): SignedAttestation;
}

/** DI token for the signer port. */
export const SIGNER_PORT = Symbol('SignerPort');
