// Gloam private state and witness implementations.
// The income and issuer attestation stay in prover-local state.
// SPDX-License-Identifier: Apache-2.0

import type { WitnessContext } from '@midnight-ntwrk/compact-runtime';
import type { Ledger } from './managed/credential/contract/index.js';

export type SchnorrSignature = {
  announcement: { x: bigint; y: bigint };
  response: bigint;
};

export type GloamPrivateState = {
  incomeMinor: bigint;
  credentialType: bigint;
  validUntil: bigint;
  attestationSignature: SchnorrSignature;
  attestationProviderId: bigint;
  userSecretKey: Uint8Array;
};

const TWO_248 = 452312848583266388373324160190187140051835877600158453279131187530910662656n;

function envVar(name: string): string | undefined {
  return typeof process === 'undefined' ? undefined : process.env?.[name];
}

function secretFromHex(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('GLOAM_USER_SECRET_HEX must be exactly 32 bytes encoded as 64 hex characters');
  }

  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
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
  if (envSecret) return secretFromHex(envSecret);

  throw new Error('getUserSecret: userSecretKey is missing; set privateState.userSecretKey or GLOAM_USER_SECRET_HEX');
}

function attestationFromStateOrEnv(
  privateState: Partial<GloamPrivateState> | undefined,
): GloamPrivateState {
  const signature = privateState?.attestationSignature ?? {
    announcement: {
      x: requiredBigintFromEnv('GLOAM_ATTESTATION_ANN_X'),
      y: requiredBigintFromEnv('GLOAM_ATTESTATION_ANN_Y'),
    },
    response: requiredBigintFromEnv('GLOAM_ATTESTATION_RESPONSE'),
  };

  return {
    incomeMinor: privateState?.incomeMinor ?? requiredBigintFromEnv('GLOAM_ATTESTED_INCOME_MINOR'),
    credentialType:
      privateState?.credentialType ?? bigintFromEnv('GLOAM_ATTESTATION_CREDENTIAL_TYPE') ?? 1n,
    validUntil: privateState?.validUntil ?? requiredBigintFromEnv('GLOAM_ATTESTATION_VALID_UNTIL'),
    attestationSignature: signature,
    attestationProviderId:
      privateState?.attestationProviderId ?? bigintFromEnv('GLOAM_ATTESTATION_PROVIDER_ID') ?? 1n,
    userSecretKey: userSecretFromStateOrEnv(privateState),
  };
}

export const witnesses = {
  getAttestedIncomeWitness: ({
    privateState,
  }: WitnessContext<Ledger, GloamPrivateState>): [
    GloamPrivateState,
    [
      { incomeMinor: bigint; credentialType: bigint; validUntil: bigint },
      SchnorrSignature,
      bigint,
    ],
  ] => {
    const state = attestationFromStateOrEnv(privateState);
    return [
      state,
      [
        {
          incomeMinor: state.incomeMinor,
          credentialType: state.credentialType,
          validUntil: state.validUntil,
        },
        state.attestationSignature,
        state.attestationProviderId,
      ],
    ];
  },

  getSchnorrReduction: (
    { privateState }: WitnessContext<Ledger, GloamPrivateState>,
    challengeHash: bigint,
  ): [GloamPrivateState, [bigint, bigint]] => {
    const quotient = challengeHash / TWO_248;
    const remainder = challengeHash % TWO_248;
    return [privateState, [quotient, remainder]];
  },

  getUserSecret: ({
    privateState,
  }: WitnessContext<Ledger, GloamPrivateState>): [GloamPrivateState, Uint8Array] => {
    return [privateState, userSecretFromStateOrEnv(privateState)];
  },
};
