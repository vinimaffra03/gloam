// DEMO-ONLY Lace adapter. Proofs run in the browser through the wallet-provided
// proof server. Browser persistence here is demo scaffolding, not product state.
import {
  BelowThresholdError,
  NoAttestationError,
  ProofReplayError,
  attestationResponseSchema,
  credentialTypeToCode,
} from '@gloam/domain';
import type { GloamPrivateState } from '@gloam/contract';
import type {
  AttestResult,
  CredentialBackend,
  DemoPublicIncomeClaim,
  ProveResult,
} from './backend';
import {
  DEMO_CREDENTIAL_TYPE,
  DEMO_PROVIDER_ID,
  createDemoValidUntil,
  credentialTypeFromLedger,
  majorToMinorUnits,
  minorToMajorUnits,
  normalizeClaimKey,
  randomRequestScope,
} from './demoContract';

type ChainModule = typeof import('./lace/chain');
type ChainLoader = () => Promise<ChainModule>;

const SECRET_KEY = 'gloam:holder-secret';
const ATTESTATION_PREFIX = 'gloam:attestation:';

interface StoredAttestation {
  incomeMinor: string;
  requestScope: string;
  claimKey: string;
  credentialType: typeof DEMO_CREDENTIAL_TYPE;
  validUntil: string;
  providerId: number;
  annX: string;
  annY: string;
  response: string;
}

function issuerApiUrl(): string {
  return process.env.NEXT_PUBLIC_ISSUER_API_URL ?? 'http://localhost:3001';
}

function contractAddress(): string {
  const address = process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS;
  if (!address) throw new Error('NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS is not configured.');
  return address;
}

function networkId(): string {
  return process.env.NEXT_PUBLIC_MIDNIGHT_NETWORK ?? 'preprod';
}

function indexerUris(): { indexerUri: string; indexerWsUri: string } {
  const indexerWsUri = process.env.NEXT_PUBLIC_MIDNIGHT_INDEXER_WS_URL
    ?? 'wss://indexer.preprod.midnight.network/api/v4/graphql/ws';
  return {
    indexerWsUri,
    indexerUri: indexerWsUri.replace(/^ws/, 'http').replace(/\/ws$/, ''),
  };
}

function attestationKey(holderRef: string): string {
  return `${ATTESTATION_PREFIX}${holderRef.trim().toLowerCase()}`;
}

export class LaceCredentialBackend implements CredentialBackend {
  readonly demoOnly = true as const;
  readonly modeLabel = `lace · ${networkId()}`;

  readonly #chainLoader: ChainLoader;
  #chain: ChainModule | null = null;
  #session: import('./lace/chain').LaceSession | null = null;
  #flowListener: ((message: string | undefined) => void) | undefined;

  constructor(chainLoader: ChainLoader = async () => await import('./lace/chain')) {
    this.#chainLoader = chainLoader;
  }

  setFlowListener(listener: (message: string | undefined) => void): void {
    this.#flowListener = listener;
  }

  async #loadChain(): Promise<ChainModule> {
    if (!this.#chain) this.#chain = await this.#chainLoader();
    return this.#chain;
  }

  // Demo-grade only: a product holder secret belongs in protected wallet storage.
  #holderSecret(chain: ChainModule): Uint8Array {
    const existing = window.localStorage.getItem(SECRET_KEY);
    if (existing && /^[0-9a-f]{64}$/.test(existing)) return chain.hexToBytes(existing);

    const fresh = globalThis.crypto.getRandomValues(new Uint8Array(32));
    window.localStorage.setItem(SECRET_KEY, chain.bytesToHex(fresh));
    return fresh;
  }

  async attest(holderRef: string, incomeMajor: bigint): Promise<AttestResult> {
    const chain = await this.#loadChain();
    const secret = this.#holderSecret(chain);
    const requestScope = randomRequestScope();
    const identity = chain.deriveClaim(secret, requestScope);
    const incomeMinor = majorToMinorUnits(incomeMajor);
    const validUntil = createDemoValidUntil();

    const response = await fetch(`${issuerApiUrl()}/attest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        incomeMinor: incomeMinor.toString(),
        claimKey: identity.claimKeyHex,
        credentialType: DEMO_CREDENTIAL_TYPE,
        validUntil: validUntil.toString(),
        providerId: DEMO_PROVIDER_ID,
      }),
    });
    if (!response.ok) {
      throw new Error(`Issuer API /attest failed: ${response.status} ${await response.text()}`);
    }
    const attestation = attestationResponseSchema.parse(await response.json());
    if (
      attestation.incomeMinor !== incomeMinor.toString()
      || attestation.claimKey !== identity.claimKeyHex
      || attestation.credentialType !== DEMO_CREDENTIAL_TYPE
      || attestation.validUntil !== validUntil.toString()
    ) {
      throw new Error('Issuer API returned attestation metadata that does not match the request.');
    }

    const record: StoredAttestation = {
      incomeMinor: attestation.incomeMinor,
      requestScope: chain.bytesToHex(requestScope),
      claimKey: attestation.claimKey,
      credentialType: attestation.credentialType,
      validUntil: attestation.validUntil,
      providerId: attestation.providerId,
      annX: attestation.signature.announcement.x,
      annY: attestation.signature.announcement.y,
      response: attestation.signature.response,
    };
    window.localStorage.setItem(attestationKey(holderRef), JSON.stringify(record));
    return { claimKey: identity.claimKeyHex };
  }

  async proveAtLeast(holderRef: string, thresholdMajor: bigint): Promise<ProveResult> {
    const raw = window.localStorage.getItem(attestationKey(holderRef));
    if (!raw) throw new NoAttestationError();
    const record = JSON.parse(raw) as StoredAttestation;
    const chain = await this.#loadChain();
    const requestScope = chain.hexToBytes(record.requestScope);
    if (requestScope.length !== 32) throw new NoAttestationError();

    const secret = this.#holderSecret(chain);
    const identity = chain.deriveClaim(secret, requestScope);
    if (identity.claimKeyHex !== normalizeClaimKey(record.claimKey)) {
      throw new NoAttestationError();
    }

    const privateState: GloamPrivateState = {
      incomeMinor: BigInt(record.incomeMinor),
      credentialType: BigInt(credentialTypeToCode(record.credentialType)),
      validUntil: BigInt(record.validUntil),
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
        onFlow: (message) => this.#flowListener?.(message),
      });
    }

    try {
      await chain.proveIncomeAtLeast(
        this.#session,
        privateState,
        requestScope,
        majorToMinorUnits(thresholdMajor),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/below requested threshold|failed assert/i.test(message)) throw new BelowThresholdError();
      if (/already issued|already proven|already exists|Claim already/i.test(message)) {
        throw new ProofReplayError();
      }
      throw err;
    }
    return { claimKey: identity.claimKeyHex };
  }

  async getProvenClaim(claimKey: string): Promise<DemoPublicIncomeClaim | null> {
    const address = contractAddress();
    const normalized = normalizeClaimKey(claimKey);
    const chain = await this.#loadChain();
    const { indexerUri, indexerWsUri } = indexerUris();
    const claim = await chain.readClaim({
      indexerUri,
      indexerWsUri,
      networkId: networkId(),
      contractAddress: address,
      claimKeyHex: normalized,
    });
    if (claim === null) return null;
    return {
      claimKey: normalized,
      thresholdMajor: minorToMajorUnits(claim.thresholdMinor),
      credentialType: credentialTypeFromLedger(claim.credentialType),
      validUntil: claim.validUntil,
      providerId: Number(claim.providerId),
    };
  }
}
