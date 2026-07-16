import type { ConnectedAPI } from '@midnight-ntwrk/dapp-connector-api';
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

export interface WalletConnector {
  listWallets(): Promise<WalletDescriptor[]>;
  connect(walletId: string): Promise<ConnectedWallet>;
}

export interface HolderProofClient {
  prove(
    request: PublicVerificationRequestDTO,
    attestation: AttestationResponse,
    options: { onProgress(message: string): void; signal?: AbortSignal },
  ): Promise<{ claimKey: string; transactionId?: string }>;
  dispose(): Promise<void>;
}

export type HolderProofMode = 'localnet' | 'wallet';
