import { describe, it, expect } from 'vitest';
import {
  IssuerId,
  HolderRef,
  AttributeValue,
  CredentialType,
  isCredentialType,
  InvalidIssuerIdError,
  InvalidHolderRefError,
  InvalidAttributeValueError,
} from '../index.js';

describe('value objects', () => {
  it('IssuerId accepts 0..65535 and rejects out of range / non-integer', () => {
    expect(IssuerId.of(1).value).toBe(1);
    expect(() => IssuerId.of(-1)).toThrow(InvalidIssuerIdError);
    expect(() => IssuerId.of(70000)).toThrow(InvalidIssuerIdError);
    expect(() => IssuerId.of(1.5)).toThrow(InvalidIssuerIdError);
  });

  it('HolderRef trims and rejects empty', () => {
    expect(HolderRef.of('  Ana  ').value).toBe('Ana');
    expect(() => HolderRef.of('   ')).toThrow(InvalidHolderRefError);
  });

  it('AttributeValue rejects negatives', () => {
    expect(AttributeValue.of(0n).value).toBe(0n);
    expect(() => AttributeValue.of(-5n)).toThrow(InvalidAttributeValueError);
  });

  it('CredentialType.Income is a known type', () => {
    expect(isCredentialType(CredentialType.Income)).toBe(true);
    expect(isCredentialType(999)).toBe(false);
  });
});
