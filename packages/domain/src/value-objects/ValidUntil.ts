import { InvalidValidUntilError } from '../errors/index.js';

const UINT64_MAX = (1n << 64n) - 1n;

/** Exclusive Unix-seconds validity boundary signed by the issuer. */
export class ValidUntil {
  private constructor(readonly value: bigint) {}

  static of(value: bigint): ValidUntil {
    if (value <= 0n || value > UINT64_MAX) throw new InvalidValidUntilError(value);
    return new ValidUntil(value);
  }

  isExpiredAt(unixSeconds: bigint): boolean {
    return unixSeconds >= this.value;
  }

  toDecimalString(): string {
    return this.value.toString();
  }
}
