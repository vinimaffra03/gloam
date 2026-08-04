import { InvalidClaimKeyError } from '../errors/index.js';
import { bytesToHex, copyBytes32, parseHex32 } from './hex32.js';

/** Public, request-specific ledger key for one verification claim. */
export class ClaimKey {
  private constructor(private readonly bytes: Uint8Array) {}

  static fromHex(value: string): ClaimKey {
    return new ClaimKey(parseHex32(value, () => new InvalidClaimKeyError()));
  }

  static fromBytes(value: Uint8Array): ClaimKey {
    return new ClaimKey(copyBytes32(value, () => new InvalidClaimKeyError()));
  }

  toBytes(): Uint8Array {
    return new Uint8Array(this.bytes);
  }

  toHex(): string {
    return bytesToHex(this.bytes);
  }
}
