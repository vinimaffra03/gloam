// The issuer's Schnorr/Jubjub signer. It uses the generated circuit helpers so
// off-chain signatures are byte-for-byte compatible with in-circuit checks.
// Key management is intentionally demo-grade for Sprint 1.
import { GloamCredential, hexToBytes32 } from '@gloam/contract';
import { ecMulGenerator, type JubjubPoint } from '@midnight-ntwrk/compact-runtime';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import type {
  IssuerPublicKey,
  SignAttestationCommand,
  SignedAttestation,
  SignerPort,
} from '../../application/ports/signer.port.js';

const { pureCircuits } = GloamCredential;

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

  async getPublicKey(): Promise<IssuerPublicKey> {
    return { providerId: this.providerId, pk: { x: this.pk.x, y: this.pk.y } };
  }

  async sign(command: SignAttestationCommand): Promise<SignedAttestation> {
    const k = randomScalar();
    const announcement = ecMulGenerator(k);
    const holderCommitment = pureCircuits.claimCommitment(hexToBytes32(command.claimKey));
    const message: [bigint, bigint, bigint, bigint] = [
      command.incomeMinor,
      holderCommitment,
      command.credentialTypeCode,
      command.validUntil,
    ];
    const challengeFull = pureCircuits.schnorrChallenge(
      announcement.x,
      announcement.y,
      this.pk.x,
      this.pk.y,
      message,
    );
    // The in-circuit verifier truncates the challenge to 248 bits.
    const challenge = challengeFull % TWO_248;
    const response =
      (((k + challenge * this.sk) % JUBJUB_ORDER) + JUBJUB_ORDER) % JUBJUB_ORDER;

    return {
      providerId: this.providerId,
      signature: {
        announcement: { x: announcement.x, y: announcement.y },
        response,
      },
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
        // Mint a fresh key when the optional cache is corrupt or unreadable.
      }
    }

    const sk = randomScalar();
    const keyPair = { sk, pk: ecMulGenerator(sk) };
    if (keyFile) {
      try {
        fs.writeFileSync(keyFile, JSON.stringify({ sk: sk.toString() }), { mode: 0o600 });
      } catch {
        // Persistence is best-effort; in-memory signing is sufficient for the demo.
      }
    }
    return keyPair;
  }
}
