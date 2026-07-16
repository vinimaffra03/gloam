export class AuthApplicationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidAuthTokenError extends AuthApplicationError {
  constructor() {
    super('UNAUTHORIZED', 'Authentication is required.', 401);
  }
}

export class AuthConfigurationError extends AuthApplicationError {
  constructor() {
    super('AUTH_CONFIGURATION_ERROR', 'Authentication is not configured.', 500);
  }
}
