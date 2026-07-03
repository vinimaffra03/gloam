// Gloam domain errors — framework-free. Each carries a stable machine `code`
// so presentation layers (Nest / Next) can map them to responses/UI messages.

export class DomainError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class InvalidThresholdError extends DomainError {
  constructor(value: bigint) {
    super(`Threshold must be greater than zero (got ${value})`, 'INVALID_THRESHOLD');
  }
}

export class InvalidAttributeValueError extends DomainError {
  constructor(value: bigint) {
    super(`Attribute value must be non-negative (got ${value})`, 'INVALID_ATTRIBUTE_VALUE');
  }
}

export class InvalidIssuerIdError extends DomainError {
  constructor(value: number) {
    super(`Issuer id must be an integer in [0, 65535] (got ${value})`, 'INVALID_ISSUER_ID');
  }
}

export class InvalidHolderRefError extends DomainError {
  constructor() {
    super('Holder reference is required', 'INVALID_HOLDER_REF');
  }
}

/** The attested value does not satisfy the requested predicate. */
export class BelowThresholdError extends DomainError {
  constructor() {
    super('Attested value is below the requested threshold', 'BELOW_THRESHOLD');
  }
}

/** No issuer attestation exists for this holder identity (or wrong PIN). */
export class NoAttestationError extends DomainError {
  constructor() {
    super('No attestation found for this holder', 'NO_ATTESTATION');
  }
}

/** A proof for this (holder, threshold) was already issued (anti-replay). */
export class ProofReplayError extends DomainError {
  constructor() {
    super('A proof for this threshold was already issued', 'PROOF_REPLAY');
  }
}
