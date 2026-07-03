import { InvalidIssuerIdError } from '../errors/index.js';

const MAX_UINT16 = 65535;

/**
 * Identifies a registered attestation provider (issuer). Matches the contract's
 * `providers: Map<Uint<16>, JubjubPoint>` keying.
 */
export class IssuerId {
  private constructor(readonly value: number) {}

  static of(value: number): IssuerId {
    if (!Number.isInteger(value) || value < 0 || value > MAX_UINT16) {
      throw new InvalidIssuerIdError(value);
    }
    return new IssuerId(value);
  }

  equals(other: IssuerId): boolean {
    return this.value === other.value;
  }
}
