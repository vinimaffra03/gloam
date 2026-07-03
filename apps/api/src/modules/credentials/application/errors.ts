/** Requested a providerId this issuer has no signing key for. Maps to HTTP 404. */
export class UnknownProviderError extends Error {
  readonly code = 'UNKNOWN_PROVIDER';
  constructor(readonly providerId: number) {
    super(`No signing key for providerId ${providerId}`);
    this.name = 'UnknownProviderError';
  }
}
