/** The only credential shipped by the MVP. */
export const CredentialType = {
  MONTHLY_INCOME_BRL: 'MONTHLY_INCOME_BRL',
} as const;

export type CredentialType = (typeof CredentialType)[keyof typeof CredentialType];

const MONTHLY_INCOME_BRL_CODE = 1;

export function isCredentialType(value: unknown): value is CredentialType {
  return Object.values(CredentialType).includes(value as CredentialType);
}

export function credentialTypeToCode(credentialType: CredentialType): number {
  if (credentialType === CredentialType.MONTHLY_INCOME_BRL) {
    return MONTHLY_INCOME_BRL_CODE;
  }
  throw new Error(`Unsupported credential type: ${String(credentialType)}`);
}

export function credentialTypeFromCode(code: number): CredentialType | null {
  return code === MONTHLY_INCOME_BRL_CODE ? CredentialType.MONTHLY_INCOME_BRL : null;
}
