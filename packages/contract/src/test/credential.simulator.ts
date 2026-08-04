// In-process simulator for the Gloam credential contract.
// Runs circuits through compact-runtime without a proof server or Docker.
import {
  type CircuitContext,
  createCircuitContext,
  createConstructorContext,
  type JubjubPoint,
  sampleContractAddress,
} from '@midnight-ntwrk/compact-runtime';
import { Contract, type Ledger, ledger, pureCircuits } from '../managed/credential/contract/index.js';
import { type GloamPrivateState, witnesses } from '../witnesses.js';
import { createEitherTestUser } from './utils/address.js';
import { createSignedIncomeProfile, generateProviderKeyPair, generateUserSecret } from './utils/test-data.js';

const DEFAULT_REQUEST_SCOPE = new Uint8Array(32).fill(0x11);
const DEFAULT_INCOME_MINOR = 850_000n;
const DEFAULT_CREDENTIAL_TYPE = 1n;
const DEFAULT_VALID_UNTIL = 2_000_000_000n;

type SimulatorOptions = {
  readonly requestScope?: Uint8Array;
  readonly incomeMinor?: bigint;
  readonly credentialType?: bigint;
  readonly validUntil?: bigint;
  readonly providerId?: bigint;
};

type IssueAttestationInput = SimulatorOptions & {
  readonly requestScope: Uint8Array;
};

export class GloamSimulator {
  readonly contract: Contract<GloamPrivateState>;
  circuitContext: CircuitContext<GloamPrivateState>;
  readonly providerSk: bigint;
  readonly providerPk: JubjubPoint;
  readonly providerId: bigint = 1n;
  readonly userSecretKey: Uint8Array;

  constructor(options: SimulatorOptions = {}) {
    const user = createEitherTestUser('Issuer');
    this.contract = new Contract<GloamPrivateState>(witnesses);

    const keyPair = generateProviderKeyPair();
    this.providerSk = keyPair.sk;
    this.providerPk = keyPair.pk;
    this.userSecretKey = generateUserSecret();

    const initialPrivateState = this.createAttestationState({
      requestScope: options.requestScope ?? DEFAULT_REQUEST_SCOPE,
      incomeMinor: options.incomeMinor,
      credentialType: options.credentialType,
      validUntil: options.validUntil,
      providerId: options.providerId,
    });
    const { currentPrivateState, currentContractState, currentZswapLocalState } =
      this.contract.initialState(createConstructorContext(initialPrivateState, user.left.hex));

    this.circuitContext = createCircuitContext(
      sampleContractAddress(),
      currentZswapLocalState,
      currentContractState,
      currentPrivateState,
    );
    this.registerProvider(this.providerId, this.providerPk);
  }

  deriveClaimKey(userSecret: Uint8Array, requestScope: Uint8Array): Uint8Array {
    return pureCircuits.deriveClaimKey(userSecret, requestScope);
  }

  claimCommitment(claimKey: Uint8Array): bigint {
    return pureCircuits.claimCommitment(claimKey);
  }

  deriveAdminPublicKey(userSecret: Uint8Array): Uint8Array {
    return pureCircuits.deriveAdminPublicKey(userSecret);
  }

  getLedger(): Ledger {
    return ledger(this.circuitContext.currentQueryContext.state);
  }

  getPrivateState(): GloamPrivateState {
    return this.circuitContext.currentPrivateState;
  }

  issueAttestation(input: IssueAttestationInput): void {
    this.circuitContext = {
      ...this.circuitContext,
      currentPrivateState: this.createAttestationState(input),
    };
  }

  tamperIncome(incomeMinor: bigint): void {
    this.updatePrivateState({ incomeMinor });
  }

  tamperCredentialType(credentialType: bigint): void {
    this.updatePrivateState({ credentialType });
  }

  tamperValidUntil(validUntil: bigint): void {
    this.updatePrivateState({ validUntil });
  }

  registerProvider(providerId: bigint, providerPk: JubjubPoint): Ledger {
    this.circuitContext = this.contract.impureCircuits.registerProvider(
      this.circuitContext,
      providerId,
      providerPk,
    ).context;
    return this.getLedger();
  }

  proveIncomeAtLeast(requestScope: Uint8Array, thresholdMinor: bigint): Ledger {
    this.circuitContext = this.contract.impureCircuits.proveIncomeAtLeast(
      this.circuitContext,
      requestScope,
      thresholdMinor,
    ).context;
    return this.getLedger();
  }

  private createAttestationState(input: IssueAttestationInput): GloamPrivateState {
    const current = this.circuitContext?.currentPrivateState;
    const incomeMinor = input.incomeMinor ?? current?.incomeMinor ?? DEFAULT_INCOME_MINOR;
    const credentialType = input.credentialType ?? current?.credentialType ?? DEFAULT_CREDENTIAL_TYPE;
    const validUntil = input.validUntil ?? current?.validUntil ?? DEFAULT_VALID_UNTIL;
    const providerId = input.providerId ?? current?.attestationProviderId ?? this.providerId;
    const claimKey = this.deriveClaimKey(this.userSecretKey, input.requestScope);

    return createSignedIncomeProfile(
      incomeMinor,
      this.providerSk,
      this.claimCommitment(claimKey),
      credentialType,
      validUntil,
      providerId,
      this.userSecretKey,
    );
  }

  private updatePrivateState(patch: Partial<GloamPrivateState>): void {
    this.circuitContext = {
      ...this.circuitContext,
      currentPrivateState: { ...this.circuitContext.currentPrivateState, ...patch },
    };
  }
}
