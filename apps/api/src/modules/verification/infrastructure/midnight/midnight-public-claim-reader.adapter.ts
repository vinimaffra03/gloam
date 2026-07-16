import {
  GloamReadClient,
  type GloamClientConfig,
  type GloamNetwork,
} from '@gloam/contract';
import { Injectable } from '@nestjs/common';
import { InvalidConfigurationError } from '../../../../shared/errors/invalid-configuration.error.js';
import type {
  PublicClaimReader,
  PublicClaimReadResult,
} from '../../application/ports/public-claim-reader.port.js';

const NETWORKS = new Set<GloamNetwork>(['undeployed', 'testnet', 'preprod']);

@Injectable()
export class MidnightPublicClaimReaderAdapter implements PublicClaimReader {
  async readClaim(claimKey: Uint8Array, providerId: number): Promise<PublicClaimReadResult> {
    if (claimKey.length !== 32) throw new Error('claimKey must be exactly 32 bytes.');
    if (!Number.isSafeInteger(providerId) || providerId < 0 || providerId > 65535) {
      throw new Error('providerId must fit in Uint<16>.');
    }

    const { client, contractAddress } = this.configuredClient();
    const ledger = await client.readLedger(contractAddress);
    if (!ledger) throw new Error('Midnight contract state is unavailable.');

    const providerRegistered = ledger.providers.member(BigInt(providerId));
    if (!ledger.provenClaims.member(claimKey)) return { providerRegistered, claim: null };

    const claim = ledger.provenClaims.lookup(claimKey);
    const credentialType = Number(claim.credentialType);
    const claimProviderId = Number(claim.providerId);
    if (!Number.isSafeInteger(credentialType) || !Number.isSafeInteger(claimProviderId)) {
      throw new Error('Midnight claim metadata is outside the supported integer range.');
    }
    return {
      providerRegistered,
      claim: {
        claimKey: new Uint8Array(claimKey),
        thresholdMinor: claim.thresholdMinor,
        credentialType,
        validUntil: claim.validUntil,
        providerId: claimProviderId,
      },
    };
  }

  protected getEnvironment(): NodeJS.ProcessEnv {
    return process.env;
  }

  protected createClient(config: GloamClientConfig): Pick<GloamReadClient, 'readLedger'> {
    return new GloamReadClient(config);
  }

  private configuredClient(): {
    client: Pick<GloamReadClient, 'readLedger'>;
    contractAddress: string;
  } {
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
    return { client: this.createClient(config), contractAddress };
  }
}
