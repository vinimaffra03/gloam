import { describe, expect, it } from 'vitest';
import {
  ClaimKey,
  CredentialType,
  IncomeMinor,
  RequestScope,
  ValidUntil,
  credentialTypeFromCode,
  credentialTypeToCode,
  issueAttestationRequestSchema,
  publicIncomeClaimSchema,
} from '../index.js';

const HEX_32_A = '11'.repeat(32);
const HEX_32_B = '22'.repeat(32);

describe('MVP proof-of-income contracts', () => {
  it('uses one explicit credential type with a stable Compact code', () => {
    expect(CredentialType.MONTHLY_INCOME_BRL).toBe('MONTHLY_INCOME_BRL');
    expect(credentialTypeToCode(CredentialType.MONTHLY_INCOME_BRL)).toBe(1);
    expect(credentialTypeFromCode(1)).toBe(CredentialType.MONTHLY_INCOME_BRL);
    expect(credentialTypeFromCode(999)).toBeNull();
  });

  it('represents money in non-negative integer minor units', () => {
    expect(IncomeMinor.parse('600000').value).toBe(600000n);
    expect(IncomeMinor.of(850000n).toDecimalString()).toBe('850000');
    expect(() => IncomeMinor.parse('6000.00')).toThrow();
    expect(() => IncomeMinor.parse('-1')).toThrow();
    expect(() => IncomeMinor.of(-1n)).toThrow();
  });

  it('requires request scopes and claim keys to be exactly 32 bytes', () => {
    expect(RequestScope.fromHex(HEX_32_A).toHex()).toBe(HEX_32_A);
    expect(ClaimKey.fromHex(HEX_32_B).toHex()).toBe(HEX_32_B);
    expect(() => RequestScope.fromHex('11')).toThrow();
    expect(() => ClaimKey.fromHex('xyz')).toThrow();
  });

  it('treats validUntil as an exclusive Unix-seconds boundary', () => {
    const validUntil = ValidUntil.of(2_000_000_000n);
    expect(validUntil.isExpiredAt(1_999_999_999n)).toBe(false);
    expect(validUntil.isExpiredAt(2_000_000_000n)).toBe(true);
    expect(() => ValidUntil.of(0n)).toThrow();
  });

  it('validates issuer input with request-scoped signed metadata', () => {
    const parsed = issueAttestationRequestSchema.parse({
      incomeMinor: '850000',
      claimKey: HEX_32_B,
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: '2000000000',
      providerId: 1,
    });

    expect(parsed.incomeMinor).toBe('850000');
    expect(parsed.claimKey).toBe(HEX_32_B);
    expect(parsed.credentialType).toBe(CredentialType.MONTHLY_INCOME_BRL);

    expect(() =>
      issueAttestationRequestSchema.parse({
        ...parsed,
        incomeMinor: '18446744073709551616',
      }),
    ).toThrow();
  });

  it('keeps verifier claims public-only and rejects raw income fields', () => {
    const publicClaim = {
      claimKey: HEX_32_B,
      thresholdMinor: '600000',
      credentialType: CredentialType.MONTHLY_INCOME_BRL,
      validUntil: '2000000000',
      providerId: 1,
    };

    expect(publicIncomeClaimSchema.parse(publicClaim)).toEqual(publicClaim);
    expect(() =>
      publicIncomeClaimSchema.parse({
        ...publicClaim,
        incomeMinor: '850000',
      }),
    ).toThrow();
  });
});
