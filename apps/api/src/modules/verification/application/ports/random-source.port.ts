export interface RandomSource {
  randomUUID(): string;
  randomBytes(length: number): Uint8Array;
}

export const RANDOM_SOURCE = Symbol('RandomSource');
