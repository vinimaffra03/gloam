// Off-chain Schnorr (Jubjub) signing fixtures for tests.
// Adapted from midnightntwrk/example-zkloan (Apache-2.0).
import { ecMulGenerator, type JubjubPoint } from '@midnight-ntwrk/compact-runtime';
import { randomBytes } from 'node:crypto';
import { pureCircuits, type Schnorr_SchnorrSignature } from '../../managed/credential/contract/index.js';
import type { GloamPrivateState } from '../../witnesses.js';

const JUBJUB_ORDER = 6554484396890773809930967563523245729705921265872317281365359162392183254199n;
const TWO_248 = 452312848583266388373324160190187140051835877600158453279131187530910662656n;

function randomScalar(): bigint {
  const bytes = randomBytes(32);
  return BigInt(`0x${bytes.toString('hex')}`) % JUBJUB_ORDER;
}

export function generateProviderKeyPair(): { sk: bigint; pk: JubjubPoint } {
  const sk = randomScalar();
  return { sk, pk: ecMulGenerator(sk) };
}

export function generateUserSecret(): Uint8Array {
  return new Uint8Array(randomBytes(32));
}

// Signs [incomeMinor, holderCommitment, credentialType, validUntil].
export function schnorrSign(
  sk: bigint,
  msg: [bigint, bigint, bigint, bigint],
): Schnorr_SchnorrSignature {
  const pk = ecMulGenerator(sk);
  const nonce = randomScalar();
  const announcement = ecMulGenerator(nonce);
  const challengeFull = pureCircuits.schnorrChallenge(
    announcement.x,
    announcement.y,
    pk.x,
    pk.y,
    msg,
  );
  const challenge = challengeFull % TWO_248;
  const response =
    (((nonce + challenge * sk) % JUBJUB_ORDER) + JUBJUB_ORDER) % JUBJUB_ORDER;
  return { announcement, response };
}

export function createSignedIncomeProfile(
  incomeMinor: bigint,
  providerSk: bigint,
  holderCommitment: bigint,
  credentialType: bigint,
  validUntil: bigint,
  providerId: bigint = 1n,
  userSecretKey: Uint8Array = generateUserSecret(),
): GloamPrivateState {
  const signature = schnorrSign(providerSk, [
    incomeMinor,
    holderCommitment,
    credentialType,
    validUntil,
  ]);
  return {
    incomeMinor,
    credentialType,
    validUntil,
    attestationSignature: signature,
    attestationProviderId: providerId,
    userSecretKey,
  };
}
