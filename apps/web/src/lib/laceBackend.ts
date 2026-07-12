// LaceCredentialBackend — production-path implementation of the seam:
// the ZK proof is generated IN THE BROWSER (holder machine) via the proof
// server configured in the Lace wallet. Witness data lives in localStorage +
// in-memory private state and never touches any Gloam server.
//
// The chain module is dynamic-imported on first use so SSR/builds never load WASM.
import {
  BelowThresholdError,
  NoAttestationError,
  ProofReplayError,
} from '@gloam/domain';
import type { CredentialBackend, ProveResult } from './backend';
import type { GloamPrivateState } from '@gloam/contract';

type ChainModule = typeof import('./lace/chain');

const SECRET_KEY = 'gloam:holder-secret';
const ATTESTATION_PREFIX = 'gloam:attestation:';

interface StoredAttestation {
  income: string;
  providerId: number;
  annX: string;
  annY: string;
  response: string;
}

function issuerApiUrl(): string {
  return process.env.NEXT_PUBLIC_ISSUER_API_URL ?? 'http://localhost:3001';
}

function contractAddress(): string {
  const addr = process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS;
  if (!addr) throw new Error('NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS is not configured.');
  return addr;
}

function networkId(): string {
  return process.env.NEXT_PUBLIC_MIDNIGHT_NETWORK ?? 'preprod';
}

function indexerUris(): { indexerUri: string; indexerWsUri: string } {
  const ws =
    process.env.NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL ?? 'wss://indexer.preprod.midnight.network/api/v4/graphql/ws';
  return { indexerWsUri: ws, indexerUri: ws.replace(/^ws/, 'http').replace(/\/ws$/, '') };
}

function attestationKey(holderRef: string, pin: number): string {
  return `${ATTESTATION_PREFIX}${holderRef.trim().toLowerCase()}#${pin}`;
}

export class LaceCredentialBackend implements CredentialBackend {
  readonly modeLabel = `lace · ${networkId()}`;

  #chain: ChainModule | null = null;
  #session: import('./lace/chain').LaceSession | null = null;
  #flowListener: ((message: string | undefined) => void) | undefined;

  setFlowListener(listener: (message: string | undefined) => void): void {
    this.#flowListener = listener;
  }

  async #loadChain(): Promise<ChainModule> {
    if (!this.#chain) {
      this.#chain = await import('./lace/chain');
    }
    return this.#chain;
  }

  // Holder secret: generated once per browser, persisted in localStorage.
  // Demo-grade; a product would keep this in encrypted storage / passkey-gated.
  #holderSecret(chain: ChainModule): Uint8Array {
    const existing = window.localStorage.getItem(SECRET_KEY);
    if (existing && /^[0-9a-f]{64}$/.test(existing)) {
      return chain.hexToBytes(existing);
    }
    const fresh = new Uint8Array(32);
    crypto.getRandomValues(fresh);
    window.localStorage.setItem(SECRET_KEY, chain.bytesToHex(fresh));
    return fresh;
  }

  async attest(holderRef: string, pin: number, value: bigint): Promise<void> {
    const chain = await this.#loadChain();
    const holder = chain.deriveHolder(this.#holderSecret(chain), BigInt(pin));

    const res = await fetch(`${issuerApiUrl()}/attest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        income: value.toString(),
        holderKeyHash: holder.keyHash.toString(),
        providerId: 1,
      }),
    });
    if (!res.ok) throw new Error(`Issuer API /attest failed: ${res.status} ${await res.text()}`);
    const attestation = (await res.json()) as {
      providerId: number;
      signature: { announcement: { x: string; y: string }; response: string };
    };

    const record: StoredAttestation = {
      income: value.toString(),
      providerId: attestation.providerId,
      annX: attestation.signature.announcement.x,
      annY: attestation.signature.announcement.y,
      response: attestation.signature.response,
    };
    window.localStorage.setItem(attestationKey(holderRef, pin), JSON.stringify(record));
  }

  async proveAtLeast(holderRef: string, pin: number, threshold: bigint): Promise<ProveResult> {
    const raw = window.localStorage.getItem(attestationKey(holderRef, pin));
    if (!raw) throw new NoAttestationError();
    const record = JSON.parse(raw) as StoredAttestation;
    const chain = await this.#loadChain();

    const secret = this.#holderSecret(chain);
    const holder = chain.deriveHolder(secret, BigInt(pin));

    const privateState: GloamPrivateState = {
      accruedIncome: BigInt(record.income),
      attestationSignature: {
        announcement: { x: BigInt(record.annX), y: BigInt(record.annY) },
        response: BigInt(record.response),
      },
      attestationProviderId: BigInt(record.providerId),
      userSecretKey: secret,
    };

    if (!this.#session) {
      this.#session = await chain.openLaceSession({
        networkId: networkId(),
        contractAddress: contractAddress(),
        initialPrivateState: privateState,
        onFlow: (m) => this.#flowListener?.(m),
      });
    }

    try {
      await chain.proveIncomeAtLeast(this.#session, privateState, BigInt(pin), threshold);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/below requested threshold|failed assert/i.test(message)) throw new BelowThresholdError();
      if (/already issued/i.test(message)) throw new ProofReplayError();
      throw err;
    }
    return { holderKey: holder.publicKeyHex };
  }

  async getProvenThreshold(holderKeyHex: string): Promise<bigint | null> {
    const address = contractAddress();
    const chain = await this.#loadChain();
    const { indexerUri, indexerWsUri } = indexerUris();
    return chain.readProvenThreshold({
      indexerUri,
      indexerWsUri,
      networkId: networkId(),
      contractAddress: address,
      holderKeyHex,
    });
  }
}
