// Framework-free domain errors with stable machine codes for presentation layers.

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

export class InvalidIncomeMinorError extends DomainError {
  constructor(value: bigint | string) {
    super(
      `Income minor units must be a Uint<64> decimal integer (got ${value})`,
      'INVALID_INCOME_MINOR',
    );
  }
}

export class InvalidRequestScopeError extends DomainError {
  constructor() {
    super('Request scope must be exactly 32 bytes', 'INVALID_REQUEST_SCOPE');
  }
}

export class InvalidClaimKeyError extends DomainError {
  constructor() {
    super('Claim key must be exactly 32 bytes', 'INVALID_CLAIM_KEY');
  }
}

export class InvalidValidUntilError extends DomainError {
  constructor(value: bigint) {
    super(
      `validUntil must be a positive Uint<64> Unix timestamp (got ${value})`,
      'INVALID_VALID_UNTIL',
    );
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

export class BelowThresholdError extends DomainError {
  constructor() {
    super('Attested value is below the requested threshold', 'BELOW_THRESHOLD');
  }
}

export class NoAttestationError extends DomainError {
  constructor() {
    super('No attestation found for this request', 'NO_ATTESTATION');
  }
}

export class ProofReplayError extends DomainError {
  constructor() {
    super('This request claim has already been proven', 'PROOF_REPLAY');
  }
}
