export class InvalidConfigurationError extends Error {
  readonly code = 'INVALID_CONFIGURATION';
  readonly statusCode = 500;

  constructor(message = 'The API is not configured.') {
    super(message);
    this.name = new.target.name;
  }
}
