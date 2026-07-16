import { InvalidRequestScopeError } from '../errors/index.js';
import { bytesToHex, copyBytes32, parseHex32 } from './hex32.js';

/** Random request-scoped salt. It is never reused across verification requests. */
export class RequestScope {
  private constructor(private readonly bytes: Uint8Array) {}

  static fromHex(value: string): RequestScope {
    return new RequestScope(parseHex32(value, () => new InvalidRequestScopeError()));
  }

  static fromBytes(value: Uint8Array): RequestScope {
    return new RequestScope(copyBytes32(value, () => new InvalidRequestScopeError()));
  }

  toBytes(): Uint8Array {
    return new Uint8Array(this.bytes);
  }

  toHex(): string {
    return bytesToHex(this.bytes);
  }
}
