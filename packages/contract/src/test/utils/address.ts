// Test helpers for encoding a Zswap coin public key / contract address.
// Adapted from midnightntwrk/example-zkloan (Apache-2.0).
import { encodeCoinPublicKey, encodeContractAddress } from '@midnight-ntwrk/compact-runtime';

export const toHexPadded = (str: string, len = 64) =>
  Buffer.from(str, 'ascii').toString('hex').padStart(len, '0');

export const encodeToPK = (str: string): any => ({
  bytes: encodeCoinPublicKey(toHexPadded(str)),
  hex: toHexPadded(str),
});

export const encodeToAddress = (str: string): any => ({
  bytes: encodeContractAddress(toHexPadded(str)),
});

export const createEitherTestUser = (str: string) => ({
  is_left: true,
  left: encodeToPK(str),
  right: encodeToAddress(''),
});
