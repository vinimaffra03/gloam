import type { InitialAPI } from '@midnight-ntwrk/dapp-connector-api';
import type { ConnectedWallet, WalletConnector, WalletDescriptor } from './contracts';

type WalletRegistry = Record<string, InitialAPI>;

function defaultRegistry(): WalletRegistry {
  return window.midnight ?? {};
}

function descriptor(id: string, api: InitialAPI): WalletDescriptor {
  return {
    id,
    name: api.name.trim() || 'Midnight wallet',
    rdns: api.rdns,
    apiVersion: api.apiVersion,
  };
}

export class InjectedMidnightWalletConnector implements WalletConnector {
  constructor(
    private readonly injected?: WalletRegistry,
    private readonly networkId = process.env.NEXT_PUBLIC_MIDNIGHT_NETWORK?.trim() || 'preprod',
  ) {}

  private registry(): WalletRegistry {
    return this.injected ?? defaultRegistry();
  }

  async listWallets(): Promise<WalletDescriptor[]> {
    return Object.entries(this.registry())
      .filter((entry): entry is [string, InitialAPI] => Boolean(entry[1]?.connect))
      .map(([id, api]) => descriptor(id, api))
      .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  }

  async connect(walletId: string): Promise<ConnectedWallet> {
    const initialApi = this.registry()[walletId];
    if (!initialApi) throw new Error('The selected wallet is no longer available. Refresh and try again.');
    const api = await initialApi.connect(this.networkId);
    const status = await api.getConnectionStatus();
    if (status.status !== 'connected') throw new Error('The wallet connection was not completed.');
    if (status.networkId !== this.networkId) {
      throw new Error(`Switch the wallet to ${this.networkId} and try again.`);
    }
    return { descriptor: descriptor(walletId, initialApi), networkId: status.networkId, api };
  }
}
