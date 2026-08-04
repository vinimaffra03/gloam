import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { RandomSource } from '../../application/ports/random-source.port.js';
import type { TokenHasher } from '../../application/ports/token-hasher.port.js';

export class NodeCryptoAdapter implements RandomSource, TokenHasher {
  randomUUID(): string {
    return randomUUID();
  }

  randomBytes(length: number): Uint8Array {
    return new Uint8Array(randomBytes(length));
  }

  sha256(value: Uint8Array): Uint8Array {
    return new Uint8Array(createHash('sha256').update(value).digest());
  }
}
