import {
  ClaimKey,
  CredentialType,
  IncomeMinor,
  credentialTypeFromCode,
  credentialTypeToCode,
} from '@gloam/domain';

export const BRL_MINOR_UNITS = 100n;
export const DEMO_CREDENTIAL_TYPE = CredentialType.MONTHLY_INCOME_BRL;
export const DEMO_CREDENTIAL_TYPE_CODE = BigInt(credentialTypeToCode(DEMO_CREDENTIAL_TYPE));
export const DEMO_PROVIDER_ID = 1;
export const DEMO_VALIDITY_SECONDS = 15n * 60n;

export function majorToMinorUnits(major: bigint): bigint {
  return IncomeMinor.of(major * BRL_MINOR_UNITS).value;
}

export function minorToMajorUnits(minor: bigint): bigint {
  const value = IncomeMinor.of(minor).value;
  if (value % BRL_MINOR_UNITS !== 0n) {
    throw new Error('Demo claim threshold must resolve to a whole BRL amount.');
  }
  return value / BRL_MINOR_UNITS;
}

export function createDemoValidUntil(nowMs = Date.now()): bigint {
  if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error('Invalid demo clock.');
  return BigInt(Math.floor(nowMs / 1000)) + DEMO_VALIDITY_SECONDS;
}

export function randomRequestScope(): Uint8Array {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure randomness is required to create a demo request scope.');
  }
  return globalThis.crypto.getRandomValues(new Uint8Array(32));
}

export function normalizeClaimKey(value: string): string {
  return ClaimKey.fromHex(value).toHex();
}

export function credentialTypeFromLedger(code: bigint): typeof DEMO_CREDENTIAL_TYPE {
  const credentialType = credentialTypeFromCode(Number(code));
  if (credentialType !== DEMO_CREDENTIAL_TYPE) {
    throw new Error(`Unsupported credential type code: ${code}`);
  }
  return credentialType;
}
