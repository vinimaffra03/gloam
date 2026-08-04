/** Requested a providerId this issuer has no signing key for. Maps to HTTP 404. */
export class UnknownProviderError extends Error {
  readonly code = 'UNKNOWN_PROVIDER';
  constructor(readonly providerId: number) {
    super(`No signing key for providerId ${providerId}`);
    this.name = 'UnknownProviderError';
  }
}

/** The legacy free-form issuer route is available only for the local demo. */
export class DevIssuerDisabledError extends Error {
  readonly code = 'DEV_ISSUER_DISABLED';

  constructor() {
    super('The development issuer route is disabled.');
    this.name = 'DevIssuerDisabledError';
  }
}
