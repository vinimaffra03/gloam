import { InvalidIncomeMinorError } from '../errors/index.js';

const UINT64_MAX = (1n << 64n) - 1n;

/** Monthly BRL income in centavos. Wire representations use decimal strings. */
export class IncomeMinor {
  private constructor(readonly value: bigint) {}

  static of(value: bigint): IncomeMinor {
    if (value < 0n || value > UINT64_MAX) throw new InvalidIncomeMinorError(value);
    return new IncomeMinor(value);
  }

  static parse(value: string): IncomeMinor {
    if (!/^\d+$/.test(value)) throw new InvalidIncomeMinorError(value);
    return IncomeMinor.of(BigInt(value));
  }

  toDecimalString(): string {
    return this.value.toString();
  }
}
