export interface TokenHasher {
  sha256(value: Uint8Array): Uint8Array;
}

export const TOKEN_HASHER = Symbol('TokenHasher');
