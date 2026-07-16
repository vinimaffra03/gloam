import type { ContractAddress, SigningKey } from '@midnight-ntwrk/midnight-js-protocol/compact-runtime';
import * as ledger from '@midnight-ntwrk/midnight-js-protocol/ledger';
import type {
  MidnightProvider,
  PrivateStateProvider,
  WalletProvider,
  ZKConfigProvider,
} from '@midnight-ntwrk/midnight-js-types';
import { createProofProvider } from '@midnight-ntwrk/midnight-js-types';
import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import { findDeployedContract, submitCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/compact-js';
import {
  GloamCredential,
  witnesses,
  type GloamPrivateState,
} from '@gloam/contract';
import type { AttestationResponse, PublicVerificationRequestDTO } from '@gloam/domain';
import { assertAttestationMatches, createHolderPrivateState, deriveHolderClaimKey } from './claim';
import type { ConnectedWallet, HolderProofClient } from './contracts';

type GloamContract = GloamCredential.Contract<GloamPrivateState>;
type CircuitKey = 'proveIncomeAtLeast' | 'registerProvider' | 'removeProvider';

const PRIVATE_STATE_ID = 'gloamProductHolderState';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.trim().replace(/^0x/, '');
  if (!/^[0-9a-f]+$/i.test(normalized) || normalized.length % 2 !== 0) {
    throw new Error('The wallet returned an invalid transaction.');
  }
  return new Uint8Array(normalized.match(/.{2}/g)?.map((part) => Number.parseInt(part, 16)) ?? []);
}

function inMemoryPrivateStateProvider(): PrivateStateProvider<string, GloamPrivateState> {
  const states = new Map<string, GloamPrivateState>();
  const signingKeys = new Map<ContractAddress, SigningKey>();
  let contractAddress: string | null = null;
  const key = (id: string): string => contractAddress ? `${contractAddress}:${id}` : id;

  const provider: PrivateStateProvider<string, GloamPrivateState> = {
    setContractAddress(address: ContractAddress): void { contractAddress = address; },
    async get(id: string) { return states.get(key(id)) ?? null; },
    async set(id: string, state: GloamPrivateState) { states.set(key(id), state); },
    async remove(id: string) { states.delete(key(id)); },
    async clear() { states.clear(); },
    async setSigningKey(address: ContractAddress, signingKey: SigningKey) { signingKeys.set(address, signingKey); },
    async getSigningKey(address: ContractAddress) { return signingKeys.get(address) ?? null; },
    async removeSigningKey(address: ContractAddress) { signingKeys.delete(address); },
    async clearSigningKeys() { signingKeys.clear(); },
    async exportPrivateStates(): Promise<never> { throw new Error('Private state export is disabled.'); },
    async importPrivateStates(): Promise<never> { throw new Error('Private state import is disabled.'); },
    async exportSigningKeys(): Promise<never> { throw new Error('Signing key export is disabled.'); },
    async importSigningKeys(): Promise<never> { throw new Error('Signing key import is disabled.'); },
  };
  return provider;
}

function walletPublicConfig(): { networkId: string; contractAddress: string } {
  const networkId = process.env.NEXT_PUBLIC_MIDNIGHT_NETWORK?.trim();
  const contractAddress = process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS?.trim();
  if (!networkId || !contractAddress) {
    throw new Error('Wallet proof configuration is incomplete.');
  }
  return { networkId, contractAddress };
}

export class WalletHolderProofClient implements HolderProofClient {
  private privateStateProvider: PrivateStateProvider<string, GloamPrivateState> | null = null;
  private disposed = false;

  constructor(
    private readonly wallet: ConnectedWallet,
    private readonly userSecret: Uint8Array,
  ) {}

  async prove(
    request: PublicVerificationRequestDTO,
    attestation: AttestationResponse,
    options: { onProgress(message: string): void; signal?: AbortSignal },
  ): Promise<{ claimKey: string; transactionId?: string }> {
    if (this.disposed) throw new Error('The private proof session has already been cleared.');
    options.signal?.throwIfAborted();
    const claimKey = deriveHolderClaimKey(this.userSecret, request.requestScope);
    assertAttestationMatches(request, attestation, claimKey);

    const { networkId, contractAddress } = walletPublicConfig();
    if (networkId !== this.wallet.networkId) throw new Error(`Switch the wallet to ${networkId} and try again.`);
    setNetworkId(networkId);

    options.onProgress('Preparing the wallet proof session...');
    await this.wallet.api.hintUsage([
      'getShieldedAddresses',
      'getConfiguration',
      'getProvingProvider',
      'balanceUnsealedTransaction',
      'submitTransaction',
    ]);
    const [config, addresses] = await Promise.all([
      this.wallet.api.getConfiguration(),
      this.wallet.api.getShieldedAddresses(),
    ]);
    if (config.networkId !== networkId) throw new Error(`Switch the wallet to ${networkId} and try again.`);
    if (!addresses.shieldedCoinPublicKey || !addresses.shieldedEncryptionPublicKey) {
      throw new Error('The wallet did not provide the required shielded public keys.');
    }
    if (typeof this.wallet.api.getProvingProvider !== 'function') {
      throw new Error('The wallet did not provide a compatible proving service.');
    }
    options.signal?.throwIfAborted();

    const zkBase = `${window.location.origin}/zk/credential`;
    const zkConfigProvider: ZKConfigProvider<CircuitKey> = new FetchZkConfigProvider<CircuitKey>(
      zkBase,
      fetch.bind(window),
    );
    const provingProvider = await this.wallet.api.getProvingProvider(
      zkConfigProvider.asKeyMaterialProvider(),
    );
    const proofProvider = createProofProvider(provingProvider);
    const publicDataProvider = indexerPublicDataProvider(config.indexerUri, config.indexerWsUri);
    const privateStateProvider = inMemoryPrivateStateProvider();
    this.privateStateProvider = privateStateProvider;

    const walletProvider: WalletProvider = {
      getCoinPublicKey: () => addresses.shieldedCoinPublicKey as ledger.CoinPublicKey,
      getEncryptionPublicKey: () => addresses.shieldedEncryptionPublicKey as ledger.EncPublicKey,
      balanceTx: async (transaction) => {
        options.onProgress('Authorizing the transaction in the wallet...');
        const result = await this.wallet.api.balanceUnsealedTransaction(bytesToHex(transaction.serialize()), {});
        return ledger.Transaction.deserialize(
          'signature',
          'proof',
          'binding',
          hexToBytes(result.tx),
        ) as ledger.FinalizedTransaction;
      },
    };
    const midnightProvider: MidnightProvider = {
      submitTx: async (transaction) => {
        options.onProgress('Submitting the proof transaction...');
        await this.wallet.api.submitTransaction(bytesToHex(transaction.serialize()));
        return transaction.identifiers()[0] as ledger.TransactionId;
      },
    };
    const providers = {
      privateStateProvider,
      zkConfigProvider,
      proofProvider,
      publicDataProvider,
      walletProvider,
      midnightProvider,
    };
    const compiledContract = CompiledContract.make<GloamContract>('credential', GloamCredential.Contract).pipe(
      CompiledContract.withWitnesses(witnesses),
      CompiledContract.withCompiledFileAssets(zkBase),
    );
    const privateState = createHolderPrivateState(this.userSecret, attestation);

    try {
      options.onProgress('Connecting to the Gloam contract...');
      await findDeployedContract(providers, {
        contractAddress,
        compiledContract,
        privateStateId: PRIVATE_STATE_ID,
        initialPrivateState: privateState,
      });
      await privateStateProvider.set(PRIVATE_STATE_ID, privateState);
      options.signal?.throwIfAborted();
      options.onProgress('Generating the zero-knowledge proof...');
      const finalized = await submitCallTx(providers, {
        compiledContract,
        contractAddress,
        circuitId: 'proveIncomeAtLeast',
        args: [hexToBytes(request.requestScope), BigInt(request.thresholdMinor)],
        privateStateId: PRIVATE_STATE_ID,
      });
      return { claimKey, transactionId: String(finalized.public.txId) };
    } finally {
      await privateStateProvider.clear();
      await privateStateProvider.clearSigningKeys();
      this.privateStateProvider = null;
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    await this.privateStateProvider?.clear();
    await this.privateStateProvider?.clearSigningKeys();
    this.privateStateProvider = null;
    this.userSecret.fill(0);
  }
}
