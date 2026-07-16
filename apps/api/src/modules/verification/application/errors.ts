export abstract class VerificationApplicationError extends Error {
  protected constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class MembershipRequiredError extends VerificationApplicationError {
  constructor() {
    super('MEMBERSHIP_REQUIRED', 'A verifier organization membership is required.', 403);
  }
}

export class MembershipConflictError extends VerificationApplicationError {
  constructor() {
    super('MEMBERSHIP_CONFLICT', 'The user has more than one verifier membership.', 409);
  }
}

export class VerificationRequestNotFoundError extends VerificationApplicationError {
  constructor() {
    super('VERIFICATION_REQUEST_NOT_FOUND', 'Verification request not found.', 404);
  }
}

export class VerificationRequestNotPendingError extends VerificationApplicationError {
  constructor() {
    super('VERIFICATION_REQUEST_NOT_PENDING', 'Only pending requests can be changed.', 409);
  }
}

export class InvalidHolderTokenError extends VerificationApplicationError {
  constructor() {
    super('INVALID_HOLDER_TOKEN', 'The holder authorization is invalid.', 401);
  }
}

export class ClaimKeyConflictError extends VerificationApplicationError {
  constructor() {
    super('CLAIM_KEY_CONFLICT', 'This request is already bound to another claim key.', 409);
  }
}

export class InvalidConfigurationError extends VerificationApplicationError {
  constructor(message = 'The verification service is not configured.') {
    super('INVALID_CONFIGURATION', message, 500);
  }
}
