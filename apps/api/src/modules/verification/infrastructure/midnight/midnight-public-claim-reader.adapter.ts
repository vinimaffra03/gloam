import {
  GloamReadClient,
  type GloamClientConfig,
  type GloamNetwork,
} from '@gloam/contract';
import { Injectable } from '@nestjs/common';
import { InvalidConfigurationError } from '../../../../shared/errors/invalid-configuration.error.js';
import { ChainReadUnavailableError } from '../../application/errors.js';
import type {
  PublicClaimReader,
  PublicClaimReadResult,
} from '../../application/ports/public-claim-reader.port.js';

const NETWORKS = new Set<GloamNetwork>(['undeployed', 'testnet', 'preprod']);

interface ConfiguredReadClient {
  readonly client: Pick<GloamReadClient, 'readLedger'>;
  readonly contractAddress: string;
  readonly network: GloamNetwork;
  readonly timeoutMs: number;
}

@Injectable()
export class MidnightPublicClaimReaderAdapter implements PublicClaimReader {
  private configured: ConfiguredReadClient | undefined;
  private readonly inFlightReads = new Map<string, Promise<PublicClaimReadResult>>();

  async readClaim(claimKey: Uint8Array, providerId: number): Promise<PublicClaimReadResult> {
    if (claimKey.length !== 32) throw new Error('claimKey must be exactly 32 bytes.');
    if (!Number.isSafeInteger(providerId) || providerId < 0 || providerId > 65535) {
      throw new Error('providerId must fit in Uint<16>.');
    }

    const configured = this.configuredClient();
    const readKey = `${Buffer.from(claimKey).toString('hex')}:${providerId}`;
    let read = this.inFlightReads.get(readKey);
    if (!read) {
      const createdRead = this.readObservedState(claimKey, providerId, configured);
      read = createdRead;
      this.inFlightReads.set(readKey, createdRead);
      void createdRead.then(
        () => this.deleteInFlightRead(readKey, createdRead),
        () => this.deleteInFlightRead(readKey, createdRead),
      );
    }
    return this.withTimeout(read, configured.timeoutMs);
  }

  protected getEnvironment(): NodeJS.ProcessEnv {
    return process.env;
  }

  protected createClient(config: GloamClientConfig): Pick<GloamReadClient, 'readLedger'> {
    return new GloamReadClient(config);
  }

  protected now(): Date {
    return new Date();
  }

  private async readObservedState(
    claimKey: Uint8Array,
    providerId: number,
    configured: ConfiguredReadClient,
  ): Promise<PublicClaimReadResult> {
    const { client, contractAddress, network } = configured;
    const ledger = await client.readLedger(contractAddress);
    if (!ledger) throw new Error('Midnight contract state is unavailable.');

    const observedState = {
      network,
      contractAddress,
      observedAt: this.now(),
    };

    const providerRegistered = ledger.providers.member(BigInt(providerId));
    if (!ledger.provenClaims.member(claimKey)) {
      return { providerRegistered, observedState, claim: null };
    }

    const claim = ledger.provenClaims.lookup(claimKey);
    const credentialType = Number(claim.credentialType);
    const claimProviderId = Number(claim.providerId);
    if (!Number.isSafeInteger(credentialType) || !Number.isSafeInteger(claimProviderId)) {
      throw new Error('Midnight claim metadata is outside the supported integer range.');
    }
    return {
      providerRegistered,
      observedState,
      claim: {
        claimKey: new Uint8Array(claimKey),
        thresholdMinor: claim.thresholdMinor,
        credentialType,
        validUntil: claim.validUntil,
        providerId: claimProviderId,
      },
    };
  }

  private configuredClient(): ConfiguredReadClient {
    if (this.configured) return this.configured;
    const environment = this.getEnvironment();
    const contractAddress = environment.MIDNIGHT_CONTRACT_ADDRESS?.trim();
    if (!contractAddress) {
      throw new InvalidConfigurationError(
        'MIDNIGHT_CONTRACT_ADDRESS is required for public claim reads.',
      );
    }
    const indexerWsUri = environment.MIDNIGHT_INDEXER_WS_URL?.trim();
    if (!indexerWsUri) {
      throw new InvalidConfigurationError(
        'MIDNIGHT_INDEXER_WS_URL is required for public claim reads.',
      );
    }
    const network = environment.MIDNIGHT_NETWORK ?? 'undeployed';
    if (!NETWORKS.has(network as GloamNetwork)) {
      throw new InvalidConfigurationError('MIDNIGHT_NETWORK is not supported.');
    }
    const config: GloamClientConfig = {
      network: network as GloamNetwork,
      indexerWsUri,
      indexerUri: indexerWsUri.replace(/^ws/, 'http').replace(/\/ws$/, ''),
    };
    this.configured = {
      client: this.createClient(config),
      contractAddress,
      network: network as GloamNetwork,
      timeoutMs: this.parseTimeout(environment.GLOAM_CHAIN_READ_TIMEOUT_MS),
    };
    return this.configured;
  }

  private parseTimeout(value: string | undefined): number {
    if (value === undefined) return 10_000;
    const timeoutMs = Number(value);
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
      throw new InvalidConfigurationError(
        'GLOAM_CHAIN_READ_TIMEOUT_MS must be a positive integer.',
      );
    }
    return timeoutMs;
  }

  private async withTimeout(
    read: Promise<PublicClaimReadResult>,
    timeoutMs: number,
  ): Promise<PublicClaimReadResult> {
    let timeout: NodeJS.Timeout | undefined;
    const unavailable = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new ChainReadUnavailableError()), timeoutMs);
    });
    try {
      return await Promise.race([read, unavailable]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private deleteInFlightRead(
    readKey: string,
    completedRead: Promise<PublicClaimReadResult>,
  ): void {
    if (this.inFlightReads.get(readKey) === completedRead) this.inFlightReads.delete(readKey);
  }
}
