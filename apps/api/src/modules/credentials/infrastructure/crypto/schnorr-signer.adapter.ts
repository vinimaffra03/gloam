// SchnorrSignerAdapter — the issuer's Schnorr/Jubjub signer.
//
// The signing logic is byte-for-byte compatible with the in-circuit verifier:
// it computes the challenge via `pureCircuits.schnorrChallenge` from the COMPILED
// contract (@gloam/contract), so signatures verify inside the ZK proof.
//
// DEMO-GRADE key management: the secret lives in-process and is optionally cached
// to a local file. In production it would be HSM-backed and access-controlled.
import { GloamCredential } from '@gloam/contract';
import { ecMulGenerator, type JubjubPoint } from '@midnight-ntwrk/compact-runtime';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import type { IssuerPublicKey, SignedAttestation, SignerPort } from '../../application/ports/signer.port.js';

const { pureCircuits } = GloamCredential;

// Jubjub curve subgroup order (scalar field).
const JUBJUB_ORDER = 6554484396890773809930967563523245729705921265872317281365359162392183254199n;
const TWO_248 = 452312848583266388373324160190187140051835877600158453279131187530910662656n;
const DEFAULT_PROVIDER_ID = 1;

function randomScalar(): bigint {
  return BigInt('0x' + crypto.randomBytes(32).toString('hex')) % JUBJUB_ORDER;
}

export class SchnorrSignerAdapter implements SignerPort {
  private readonly sk: bigint;
  private readonly pk: JubjubPoint;
  private readonly providerId = DEFAULT_PROVIDER_ID;

  constructor(keyFile?: string) {
    const kp = SchnorrSignerAdapter.loadOrCreate(keyFile);
    this.sk = kp.sk;
    this.pk = kp.pk;
  }

  getPublicKey(): IssuerPublicKey {
    return { providerId: this.providerId, pk: { x: this.pk.x, y: this.pk.y } };
  }

  sign(income: bigint, holderKeyHash: bigint): SignedAttestation {
    const pk = ecMulGenerator(this.sk);
    const k = randomScalar();
    const R = ecMulGenerator(k);
    const msg: [bigint, bigint] = [income, holderKeyHash];
    // The in-circuit verifier truncates the challenge to 248 bits (mod 2^248).
    const cFull = pureCircuits.schnorrChallenge(R.x, R.y, pk.x, pk.y, msg);
    const c = cFull % TWO_248;
    const s = (((k + c * this.sk) % JUBJUB_ORDER) + JUBJUB_ORDER) % JUBJUB_ORDER;
    return {
      providerId: this.providerId,
      signature: { announcement: { x: R.x, y: R.y }, response: s },
    };
  }

  private static loadOrCreate(keyFile?: string): { sk: bigint; pk: JubjubPoint } {
    if (keyFile) {
      try {
        if (fs.existsSync(keyFile)) {
          const raw = JSON.parse(fs.readFileSync(keyFile, 'utf8')) as { sk: string };
          const sk = BigInt(raw.sk);
          return { sk, pk: ecMulGenerator(sk) };
        }
      } catch {
        // Corrupt/unreadable cache — mint a fresh key.
      }
    }
    const sk = randomScalar();
    const kp = { sk, pk: ecMulGenerator(sk) };
    if (keyFile) {
      try {
        fs.writeFileSync(keyFile, JSON.stringify({ sk: sk.toString() }), { mode: 0o600 });
      } catch {
        // Persistence is best-effort; in-memory is fine for the demo.
      }
    }
    return kp;
  }
}
