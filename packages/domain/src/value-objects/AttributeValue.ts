import { InvalidAttributeValueError } from '../errors/index.js';

/**
 * The private attribute an issuer attests (e.g. income). It never leaves the
 * holder's private state; the domain only ever compares it against a threshold.
 */
export class AttributeValue {
  private constructor(readonly value: bigint) {}

  static of(value: bigint): AttributeValue {
    if (value < 0n) throw new InvalidAttributeValueError(value);
    return new AttributeValue(value);
  }
}
