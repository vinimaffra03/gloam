import type {
  Configuration,
  ConnectedAPI,
  ProvingProvider,
} from '@midnight-ntwrk/dapp-connector-api';
import type {
  AttestationResponse,
  CompleteVerificationResponse,
  PublicVerificationRequestDTO,
} from '@gloam/domain';

export type { CompleteVerificationResponse };

export interface HolderRequestApi {
  getRequest(signal?: AbortSignal): Promise<PublicVerificationRequestDTO>;
  issueSandboxAttestation(claimKey: string, signal?: AbortSignal): Promise<AttestationResponse>;
  complete(signal?: AbortSignal): Promise<CompleteVerificationResponse>;
}

export interface WalletDescriptor {
  id: string;
  name: string;
  rdns: string;
  apiVersion: string;
}

export interface ConnectedWallet {
  descriptor: WalletDescriptor;
  networkId: string;
  api: ConnectedAPI;
}

export interface WalletProofPreflight {
  wallet: ConnectedWallet;
  configuration: Configuration;
  addresses: Awaited<ReturnType<ConnectedAPI['getShieldedAddresses']>>;
  provingProvider: ProvingProvider;
  contractAddress: string;
  zkBase: string;
}

export interface WalletConnector {
  listWallets(signal?: AbortSignal): Promise<WalletDescriptor[]>;
  connect(walletId: string, signal?: AbortSignal): Promise<ConnectedWallet>;
  preflight(walletId: string, signal?: AbortSignal): Promise<WalletProofPreflight>;
}

export interface HolderProofClient {
  prove(
    request: PublicVerificationRequestDTO,
    attestation: AttestationResponse,
    options: { onProgress(message: string): void; signal?: AbortSignal },
  ): Promise<{ claimKey: string; transactionId?: string }>;
  dispose(): Promise<void>;
}

export type HolderProofMode = 'disabled' | 'localnet' | 'wallet';
