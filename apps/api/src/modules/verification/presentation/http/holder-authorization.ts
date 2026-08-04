import { InvalidHolderTokenError } from '../../application/errors.js';

export function parseHolderAuthorization(authorization: string | undefined): string {
  if (!authorization) throw new InvalidHolderTokenError();
  const match = /^Holder ([A-Za-z0-9_-]{43})$/.exec(authorization);
  if (!match?.[1]) throw new InvalidHolderTokenError();
  return match[1];
}
