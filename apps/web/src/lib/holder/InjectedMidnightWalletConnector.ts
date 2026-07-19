import type {
  InitialAPI,
  KeyMaterialProvider,
  ProvingProvider,
} from '@midnight-ntwrk/dapp-connector-api';
import type {
  ConnectedWallet,
  WalletConnector,
  WalletDescriptor,
  WalletProofPreflight,
} from './contracts';

type WalletRegistry = Record<string, InitialAPI>;
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface ConnectorOptions {
  networkId?: string;
  contractAddress?: string;
  origin?: string;
  fetcher?: Fetcher;
  operationTimeoutMs?: number;
}

const DEFAULT_OPERATION_TIMEOUT_MS = 10_000;
const MAX_OPERATION_TIMEOUT_MS = 30_000;

class WalletOperationTimeoutError extends Error {
  constructor(label: string) {
    super(`${label} timed out. Check the wallet and Midnight services, then try again.`);
    this.name = 'WalletOperationTimeoutError';
  }
}

function abortError(): DOMException {
  return new DOMException('The wallet operation was cancelled.', 'AbortError');
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function preserveBoundaryError(error: unknown): boolean {
  return error instanceof WalletOperationTimeoutError
    || (error instanceof DOMException && error.name === 'AbortError');
}

async function runBoundedWalletOperation<T>(
  label: string,
  timeoutMs: number,
  parentSignal: AbortSignal | undefined,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  throwIfAborted(parentSignal);
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onAbort);
      callback();
    };
    const onAbort = () => {
      controller.abort();
      finish(() => reject(abortError()));
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(() => reject(new WalletOperationTimeoutError(label)));
    }, timeoutMs);
    parentSignal?.addEventListener('abort', onAbort, { once: true });

    void Promise.resolve()
      .then(() => operation(controller.signal))
      .then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      );
  });
}

function defaultRegistry(): WalletRegistry {
  return window.midnight ?? {};
}

function descriptor(id: string, api: InitialAPI): WalletDescriptor {
  return {
    id,
    name: api.name.trim() || 'Midnight wallet',
    rdns: api.rdns,
    apiVersion: api.apiVersion ?? '',
  };
}

function compatibleConnector(api: InitialAPI | undefined): api is InitialAPI {
  return Boolean(api?.connect)
    && typeof api?.apiVersion === 'string'
    && /^4(?:\.|$)/.test(api.apiVersion.trim());
}

function validServiceUrl(value: string, protocols: string[]): boolean {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function zkKeyMaterialProvider(
  baseUrl: string,
  fetcher: Fetcher,
  timeoutMs: number,
  parentSignal?: AbortSignal,
): KeyMaterialProvider {
  async function artifact(path: string): Promise<Uint8Array> {
    return runBoundedWalletOperation(
      'Zero-knowledge artifact request',
      timeoutMs,
      parentSignal,
      async (signal) => {
        const response = await fetcher(new URL(path, `${baseUrl}/`).toString(), {
          method: 'GET',
          signal,
        });
        if (!response.ok) throw new Error('A required zero-knowledge artifact is unavailable.');
        return new Uint8Array(await response.arrayBuffer());
      },
    );
  }
  return {
    getProverKey: (circuit) => artifact(`keys/${encodeURIComponent(circuit)}.prover`),
    getVerifierKey: (circuit) => artifact(`keys/${encodeURIComponent(circuit)}.verifier`),
    getZKIR: (circuit) => artifact(`zkir/${encodeURIComponent(circuit)}.bzkir`),
  };
}

async function assertContractState(
  fetcher: Fetcher,
  indexerUri: string,
  contractAddress: string,
  timeoutMs: number,
  parentSignal?: AbortSignal,
): Promise<void> {
  let result: { response: Response; payload: unknown };
  try {
    result = await runBoundedWalletOperation(
      'Wallet indexer contract check',
      timeoutMs,
      parentSignal,
      async (signal) => {
        const response = await fetcher(indexerUri, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: 'query GLOAM_CONTRACT_PREFLIGHT($address: HexEncoded!) { contractAction(address: $address) { state } }',
            variables: { address: contractAddress },
          }),
          signal,
        });
        return { response, payload: await response.json().catch(() => null) };
      },
    );
  } catch (error) {
    if (preserveBoundaryError(error)) throw error;
    throw new Error('The wallet indexer is unavailable. Check its configuration and try again.');
  }
  const { response, payload } = result;
  if (!response.ok || !payload || typeof payload !== 'object' || 'errors' in payload) {
    throw new Error('The wallet indexer could not check the Gloam contract. Try again shortly.');
  }
  const data = 'data' in payload && payload.data && typeof payload.data === 'object'
    ? payload.data
    : null;
  const action = data && 'contractAction' in data && data.contractAction
    && typeof data.contractAction === 'object'
    ? data.contractAction
    : null;
  if (!action || !('state' in action) || typeof action.state !== 'string' || !action.state) {
    throw new Error('The configured Gloam contract was not found on the wallet network.');
  }
}

export class InjectedMidnightWalletConnector implements WalletConnector {
  private readonly networkId: string;
  private readonly contractAddress: string;
  private readonly configuredOrigin: string | undefined;
  private readonly configuredFetcher: Fetcher | undefined;
  private readonly operationTimeoutMs: number;

  constructor(
    private readonly injected?: WalletRegistry,
    options: ConnectorOptions = {},
  ) {
    this.networkId = options.networkId
      ?? process.env.NEXT_PUBLIC_MIDNIGHT_NETWORK?.trim()
      ?? '';
    this.contractAddress = options.contractAddress
      ?? process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS?.trim()
      ?? '';
    this.configuredOrigin = options.origin;
    this.configuredFetcher = options.fetcher;
    const configuredTimeout = options.operationTimeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS;
    this.operationTimeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
      ? Math.min(configuredTimeout, MAX_OPERATION_TIMEOUT_MS)
      : DEFAULT_OPERATION_TIMEOUT_MS;
  }

  private registry(): WalletRegistry {
    return this.injected ?? defaultRegistry();
  }

  private fetcher(): Fetcher {
    return this.configuredFetcher ?? fetch.bind(globalThis);
  }

  private origin(): string {
    return this.configuredOrigin ?? window.location.origin;
  }

  async listWallets(signal?: AbortSignal): Promise<WalletDescriptor[]> {
    throwIfAborted(signal);
    return Object.entries(this.registry())
      .filter((entry): entry is [string, InitialAPI] => compatibleConnector(entry[1]))
      .map(([id, api]) => descriptor(id, api))
      .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  }

  async connect(walletId: string, signal?: AbortSignal): Promise<ConnectedWallet> {
    throwIfAborted(signal);
    const initialApi = this.registry()[walletId];
    if (!initialApi) throw new Error('The selected wallet is no longer available. Refresh and try again.');
    if (!compatibleConnector(initialApi)) {
      throw new Error('The selected wallet does not support Midnight DApp Connector API version 4.');
    }
    if (!this.networkId || !this.contractAddress) {
      throw new Error('Wallet proof configuration is incomplete. Ask the verifier to check the public Midnight settings.');
    }
    let api;
    try {
      api = await runBoundedWalletOperation(
        'Wallet connection',
        this.operationTimeoutMs,
        signal,
        () => initialApi.connect(this.networkId),
      );
    } catch (error) {
      if (preserveBoundaryError(error)) throw error;
      throw new Error('The wallet could not connect. Unlock it, approve the request, and try again.');
    }
    const status = await runBoundedWalletOperation(
      'Wallet connection status',
      this.operationTimeoutMs,
      signal,
      () => api.getConnectionStatus(),
    );
    if (status.status !== 'connected') throw new Error('The wallet connection was not completed.');
    if (status.networkId !== this.networkId) {
      throw new Error(`Switch the wallet to ${this.networkId} and try again.`);
    }
    return { descriptor: descriptor(walletId, initialApi), networkId: status.networkId, api };
  }

  async preflight(walletId: string, signal?: AbortSignal): Promise<WalletProofPreflight> {
    const wallet = await this.connect(walletId, signal);
    const { api } = wallet;
    if (
      typeof api.hintUsage !== 'function'
      || typeof api.getConfiguration !== 'function'
      || typeof api.getShieldedAddresses !== 'function'
      || typeof api.getProvingProvider !== 'function'
    ) {
      throw new Error('The wallet does not provide the required Midnight proof capabilities.');
    }
    await runBoundedWalletOperation(
      'Wallet capability approval',
      this.operationTimeoutMs,
      signal,
      () => api.hintUsage([
        'getShieldedAddresses',
        'getConfiguration',
        'getProvingProvider',
        'balanceUnsealedTransaction',
        'submitTransaction',
      ]),
    );
    const [configuration, addresses] = await Promise.all([
      runBoundedWalletOperation(
        'Wallet service configuration',
        this.operationTimeoutMs,
        signal,
        () => api.getConfiguration(),
      ),
      runBoundedWalletOperation(
        'Wallet shielded addresses',
        this.operationTimeoutMs,
        signal,
        () => api.getShieldedAddresses(),
      ),
    ]);
    if (configuration.networkId !== this.networkId) {
      throw new Error(`Switch the wallet services to ${this.networkId} and try again.`);
    }
    if (
      !validServiceUrl(configuration.indexerUri, ['http:', 'https:'])
      || !validServiceUrl(configuration.indexerWsUri, ['ws:', 'wss:'])
      || !validServiceUrl(configuration.substrateNodeUri, ['http:', 'https:', 'ws:', 'wss:'])
    ) {
      throw new Error('The wallet service configuration is incomplete or invalid.');
    }
    if (!addresses.shieldedCoinPublicKey || !addresses.shieldedEncryptionPublicKey) {
      throw new Error('The wallet did not provide the required shielded public keys.');
    }

    const zkBase = `${this.origin()}/zk/credential`;
    let provingProvider: ProvingProvider;
    try {
      provingProvider = await runBoundedWalletOperation(
        'Wallet proving service',
        this.operationTimeoutMs,
        signal,
        () => api.getProvingProvider(
          zkKeyMaterialProvider(zkBase, this.fetcher(), this.operationTimeoutMs, signal),
        ),
      );
    } catch (error) {
      if (preserveBoundaryError(error)) throw error;
      throw new Error('The wallet proving service is unavailable. Check the wallet and try again.');
    }
    if (
      !provingProvider
      || typeof provingProvider.prove !== 'function'
      || typeof provingProvider.check !== 'function'
    ) {
      throw new Error('The wallet did not provide a compatible proving service.');
    }
    await assertContractState(
      this.fetcher(),
      configuration.indexerUri,
      this.contractAddress,
      this.operationTimeoutMs,
      signal,
    );
    return {
      wallet,
      configuration,
      addresses,
      provingProvider,
      contractAddress: this.contractAddress,
      zkBase,
    };
  }
}
