// Gloam — private state + witness implementations.
// Adapted from midnightntwrk/example-zkloan (Apache-2.0).
//
// The attribute value and the issuer's attestation signature live ONLY here,
// in the prover's local private state. They never reach the public ledger.
// SPDX-License-Identifier: Apache-2.0

import { Ledger } from './managed/credential/contract/index.js';
import { WitnessContext } from '@midnight-ntwrk/compact-runtime';

export type SchnorrSignature = {
  announcement: { x: bigint; y: bigint };
  response: bigint;
};

// Single 32-byte secret per browser/CLI instance. Drives the holder identity
// (deriveUserPublicKey(secret, pin)) and, for the deployer, the issuer/admin
// role (deriveAdminPublicKey(secret)). `ownPublicKey()` is never consulted.
export type GloamPrivateState = {
  accruedIncome: bigint;
  attestationSignature: SchnorrSignature;
  attestationProviderId: bigint;
  userSecretKey: Uint8Array;
};

// 2^248 — used to reduce the BLS12-381 challenge hash into Jubjub's scalar field.
const TWO_248 = 452312848583266388373324160190187140051835877600158453279131187530910662656n;

// Browser-safe env access: the fallbacks below are CLI/localnet-only, but this
// module is also bundled for the browser, where `process` may not exist.
function envVar(name: string): string | undefined {
  return typeof process === 'undefined' ? undefined : process.env?.[name];
}

function secretFromHex(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('GLOAM_USER_SECRET_HEX must be exactly 32 bytes encoded as 64 hex characters');
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bigintFromEnv(name: string): bigint | undefined {
  const value = envVar(name);
  if (!value) return undefined;
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be a non-negative decimal integer string`);
  }
  return BigInt(value);
}

function requiredBigintFromEnv(name: string): bigint {
  const value = bigintFromEnv(name);
  if (value === undefined) {
    throw new Error(`${name} is required when attestation private state is not provided`);
  }
  return value;
}

function userSecretFromStateOrEnv(privateState: Partial<GloamPrivateState> | undefined): Uint8Array {
  if (privateState?.userSecretKey?.length === 32) {
    return privateState.userSecretKey;
  }

  const envSecret = envVar('GLOAM_USER_SECRET_HEX');
  if (envSecret) {
    return secretFromHex(envSecret);
  }

  throw new Error('getUserSecret: userSecretKey is missing; set privateState.userSecretKey or GLOAM_USER_SECRET_HEX');
}

function attestationFromStateOrEnv(privateState: Partial<GloamPrivateState> | undefined): GloamPrivateState {
  const signature = privateState?.attestationSignature ?? {
    announcement: {
      x: requiredBigintFromEnv('GLOAM_ATTESTATION_ANN_X'),
      y: requiredBigintFromEnv('GLOAM_ATTESTATION_ANN_Y'),
    },
    response: requiredBigintFromEnv('GLOAM_ATTESTATION_RESPONSE'),
  };

  return {
    accruedIncome: privateState?.accruedIncome ?? requiredBigintFromEnv('GLOAM_ATTESTED_INCOME'),
    attestationSignature: signature,
    attestationProviderId: privateState?.attestationProviderId ?? bigintFromEnv('GLOAM_ATTESTATION_PROVIDER_ID') ?? 1n,
    userSecretKey: userSecretFromStateOrEnv(privateState),
  };
}

export const witnesses = {
  // Exposes the issuer-attested attribute profile + signature to the circuit.
  getAttestedIncomeWitness: ({
    privateState,
  }: WitnessContext<Ledger, GloamPrivateState>): [
    GloamPrivateState,
    [{ accruedIncome: bigint }, SchnorrSignature, bigint],
  ] => {
    const state = attestationFromStateOrEnv(privateState);
    return [state, [{ accruedIncome: state.accruedIncome }, state.attestationSignature, state.attestationProviderId]];
  },

  // Witness-assisted division of the challenge hash by 2^248 so the truncated
  // challenge fits in the Jubjub scalar field (see schnorr.compact).
  getSchnorrReduction: (
    { privateState }: WitnessContext<Ledger, GloamPrivateState>,
    challengeHash: bigint,
  ): [GloamPrivateState, [bigint, bigint]] => {
    const q = challengeHash / TWO_248;
    const r = challengeHash % TWO_248;
    return [privateState, [q, r]];
  },

  // The single source of caller identity. Validate length so a malformed
  // witness is rejected at proof time, not on-chain.
  getUserSecret: ({
    privateState,
  }: WitnessContext<Ledger, GloamPrivateState>): [GloamPrivateState, Uint8Array] => {
    return [privateState, userSecretFromStateOrEnv(privateState)];
  },
};
