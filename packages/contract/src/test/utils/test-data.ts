// Off-chain Schnorr (Jubjub) signing fixtures for tests.
// Adapted from midnightntwrk/example-zkloan (Apache-2.0).
import { type GloamPrivateState } from '../../witnesses.js';
import { pureCircuits, type Schnorr_SchnorrSignature } from '../../managed/credential/contract/index.js';
import { ecMulGenerator, type JubjubPoint } from '@midnight-ntwrk/compact-runtime';
import * as crypto from 'crypto';

// Jubjub curve subgroup order (scalar field).
const JUBJUB_ORDER = 6554484396890773809930967563523245729705921265872317281365359162392183254199n;
const TWO_248 = 452312848583266388373324160190187140051835877600158453279131187530910662656n;

function randomScalar(): bigint {
  const bytes = crypto.randomBytes(32);
  return BigInt('0x' + bytes.toString('hex')) % JUBJUB_ORDER;
}

export function generateProviderKeyPair(): { sk: bigint; pk: JubjubPoint } {
  const sk = randomScalar();
  return { sk, pk: ecMulGenerator(sk) };
}

export function generateUserSecret(): Uint8Array {
  return new Uint8Array(crypto.randomBytes(32));
}

// Schnorr signature over a 2-field message [income, holderKeyHash].
export function schnorrSign(sk: bigint, msg: [bigint, bigint]): Schnorr_SchnorrSignature {
  const pk = ecMulGenerator(sk);
  const k = randomScalar();
  const R = ecMulGenerator(k);
  // The in-circuit verifier truncates the challenge to 248 bits (mod 2^248).
  const cFull = pureCircuits.schnorrChallenge(R.x, R.y, pk.x, pk.y, msg);
  const c = cFull % TWO_248;
  const s = (((k + c * sk) % JUBJUB_ORDER) + JUBJUB_ORDER) % JUBJUB_ORDER;
  return { announcement: R, response: s };
}

// Builds an issuer-attested private state for a holder.
export function createSignedIncomeProfile(
  accruedIncome: bigint,
  providerSk: bigint,
  holderKeyHash: bigint,
  providerId: bigint = 1n,
  userSecretKey: Uint8Array = generateUserSecret(),
): GloamPrivateState {
  const signature = schnorrSign(providerSk, [accruedIncome, holderKeyHash]);
  return {
    accruedIncome,
    attestationSignature: signature,
    attestationProviderId: providerId,
    userSecretKey,
  };
}
