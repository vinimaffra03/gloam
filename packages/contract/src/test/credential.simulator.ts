// In-process simulator for the Gloam credential contract.
// Runs circuits via compact-runtime — no proof server / Docker required.
// Adapted from midnightntwrk/example-zkloan (Apache-2.0).
import {
  type CircuitContext,
  createConstructorContext,
  createCircuitContext,
  sampleContractAddress,
  type JubjubPoint,
  transientHash,
  CompactTypeBytes,
} from '@midnight-ntwrk/compact-runtime';
import { Contract, type Ledger, ledger, pureCircuits } from '../managed/credential/contract/index.js';
import { type GloamPrivateState, witnesses } from '../witnesses.js';
import { createEitherTestUser } from './utils/address.js';
import { createSignedIncomeProfile, generateProviderKeyPair, generateUserSecret } from './utils/test-data.js';

const bytes32Type = new CompactTypeBytes(32);

export class GloamSimulator {
  readonly contract: Contract<GloamPrivateState>;
  circuitContext: CircuitContext<GloamPrivateState>;
  readonly providerSk: bigint;
  readonly providerPk: JubjubPoint;
  readonly providerId: bigint = 1n;
  readonly userSecretKey: Uint8Array;

  constructor(accruedIncome = 5000n, pin = 1234n) {
    const user = createEitherTestUser('Issuer');
    this.contract = new Contract<GloamPrivateState>(witnesses);

    const kp = generateProviderKeyPair();
    this.providerSk = kp.sk;
    this.providerPk = kp.pk;
    this.userSecretKey = generateUserSecret();

    // Issuer signs [income, holderKeyHash] into the holder's private state.
    const holderKeyHash = this.computeHolderKeyHash(this.userSecretKey, pin);
    const initialPrivateState = createSignedIncomeProfile(
      accruedIncome,
      this.providerSk,
      holderKeyHash,
      this.providerId,
      this.userSecretKey,
    );

    const { currentPrivateState, currentContractState, currentZswapLocalState } = this.contract.initialState(
      createConstructorContext(initialPrivateState, user.left.hex),
    );
    this.circuitContext = createCircuitContext(
      sampleContractAddress(),
      currentZswapLocalState,
      currentContractState,
      currentPrivateState,
    );

    // Deployer is issuer/admin; register the attestation provider key.
    this.registerProvider(this.providerId, this.providerPk);
  }

  public deriveUserPublicKey(userSecret: Uint8Array, pin: bigint): Uint8Array {
    return pureCircuits.deriveUserPublicKey(userSecret, pin);
  }

  public deriveAdminPublicKey(userSecret: Uint8Array): Uint8Array {
    return pureCircuits.deriveAdminPublicKey(userSecret);
  }

  public computeHolderKeyHash(userSecret: Uint8Array, pin: bigint): bigint {
    return transientHash(bytes32Type, this.deriveUserPublicKey(userSecret, pin));
  }

  public getLedger(): Ledger {
    return ledger(this.circuitContext.currentQueryContext.state);
  }

  public getPrivateState(): GloamPrivateState {
    return this.circuitContext.currentPrivateState;
  }

  // Tamper helper for negative tests: changes the income WITHOUT re-signing,
  // so the issuer's attestation no longer matches.
  public tamperIncome(newIncome: bigint): void {
    this.circuitContext = {
      ...this.circuitContext,
      currentPrivateState: { ...this.circuitContext.currentPrivateState, accruedIncome: newIncome },
    };
  }

  public registerProvider(providerId: bigint, providerPk: JubjubPoint): Ledger {
    this.circuitContext = this.contract.impureCircuits.registerProvider(this.circuitContext, providerId, providerPk).context;
    return this.getLedger();
  }

  public proveIncomeAtLeast(secretPin: bigint, threshold: bigint): Ledger {
    this.circuitContext = this.contract.impureCircuits.proveIncomeAtLeast(this.circuitContext, secretPin, threshold).context;
    return this.getLedger();
  }
}
