import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type UserSecretKey = Uint8Array;

export type RequestScope = Uint8Array;

export type ClaimKey = Uint8Array;

export type AdminPublicKey = Uint8Array;

export type Schnorr_SchnorrSignature = { announcement: __compactRuntime.JubjubPoint;
                                         response: bigint
                                       };

export type Witnesses<PS> = {
  getSchnorrReduction(context: __compactRuntime.WitnessContext<Ledger, PS>,
                      challengeHash_0: bigint): [PS, [bigint, bigint]];
  getUserSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, UserSecretKey];
  getAttestedIncomeWitness(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, [{ incomeMinor: bigint,
                                                                                          credentialType: bigint,
                                                                                          validUntil: bigint
                                                                                        },
                                                                                        Schnorr_SchnorrSignature,
                                                                                        bigint]];
}

export type ImpureCircuits<PS> = {
  proveIncomeAtLeast(context: __compactRuntime.CircuitContext<PS>,
                     requestScope_0: RequestScope,
                     thresholdMinor_0: bigint): __compactRuntime.CircuitResults<PS, []>;
  registerProvider(context: __compactRuntime.CircuitContext<PS>,
                   providerId_0: bigint,
                   providerPk_0: __compactRuntime.JubjubPoint): __compactRuntime.CircuitResults<PS, []>;
  removeProvider(context: __compactRuntime.CircuitContext<PS>,
                 providerId_0: bigint): __compactRuntime.CircuitResults<PS, []>;
}

export type ProvableCircuits<PS> = {
  proveIncomeAtLeast(context: __compactRuntime.CircuitContext<PS>,
                     requestScope_0: RequestScope,
                     thresholdMinor_0: bigint): __compactRuntime.CircuitResults<PS, []>;
  registerProvider(context: __compactRuntime.CircuitContext<PS>,
                   providerId_0: bigint,
                   providerPk_0: __compactRuntime.JubjubPoint): __compactRuntime.CircuitResults<PS, []>;
  removeProvider(context: __compactRuntime.CircuitContext<PS>,
                 providerId_0: bigint): __compactRuntime.CircuitResults<PS, []>;
}

export type PureCircuits = {
  deriveClaimKey(sk_0: UserSecretKey, requestScope_0: RequestScope): ClaimKey;
  claimCommitment(claimKey_0: ClaimKey): bigint;
  deriveAdminPublicKey(sk_0: UserSecretKey): AdminPublicKey;
  schnorrChallenge(ann_x_0: bigint,
                   ann_y_0: bigint,
                   pk_x_0: bigint,
                   pk_y_0: bigint,
                   msg_0: bigint[]): bigint;
}

export type Circuits<PS> = {
  deriveClaimKey(context: __compactRuntime.CircuitContext<PS>,
                 sk_0: UserSecretKey,
                 requestScope_0: RequestScope): __compactRuntime.CircuitResults<PS, ClaimKey>;
  claimCommitment(context: __compactRuntime.CircuitContext<PS>,
                  claimKey_0: ClaimKey): __compactRuntime.CircuitResults<PS, bigint>;
  deriveAdminPublicKey(context: __compactRuntime.CircuitContext<PS>,
                       sk_0: UserSecretKey): __compactRuntime.CircuitResults<PS, AdminPublicKey>;
  proveIncomeAtLeast(context: __compactRuntime.CircuitContext<PS>,
                     requestScope_0: RequestScope,
                     thresholdMinor_0: bigint): __compactRuntime.CircuitResults<PS, []>;
  registerProvider(context: __compactRuntime.CircuitContext<PS>,
                   providerId_0: bigint,
                   providerPk_0: __compactRuntime.JubjubPoint): __compactRuntime.CircuitResults<PS, []>;
  removeProvider(context: __compactRuntime.CircuitContext<PS>,
                 providerId_0: bigint): __compactRuntime.CircuitResults<PS, []>;
  schnorrChallenge(context: __compactRuntime.CircuitContext<PS>,
                   ann_x_0: bigint,
                   ann_y_0: bigint,
                   pk_x_0: bigint,
                   pk_y_0: bigint,
                   msg_0: bigint[]): __compactRuntime.CircuitResults<PS, bigint>;
}

export type Ledger = {
  readonly employerAdmin: AdminPublicKey;
  providers: {
    isEmpty(): boolean;
    size(): bigint;
    member(key_0: bigint): boolean;
    lookup(key_0: bigint): __compactRuntime.JubjubPoint;
    [Symbol.iterator](): Iterator<[bigint, __compactRuntime.JubjubPoint]>
  };
  provenClaims: {
    isEmpty(): boolean;
    size(): bigint;
    member(key_0: ClaimKey): boolean;
    lookup(key_0: ClaimKey): { thresholdMinor: bigint,
                               credentialType: bigint,
                               validUntil: bigint,
                               providerId: bigint
                             };
    [Symbol.iterator](): Iterator<[ClaimKey, { thresholdMinor: bigint,
  credentialType: bigint,
  validUntil: bigint,
  providerId: bigint
}]>
  };
  usedNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
}

export type ContractReferenceLocations = any;

export declare const contractReferenceLocations : ContractReferenceLocations;

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>): __compactRuntime.ConstructorResult<PS>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
