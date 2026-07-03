/**
 * The kind of fact being attested. Credential #1 is income; the mechanism is
 * generic (employment, tenure, accreditation, ...). Numeric so it maps cleanly
 * to the contract's provider/credential keying.
 */
export const CredentialType = {
  Income: 1,
} as const;

export type CredentialType = (typeof CredentialType)[keyof typeof CredentialType];

export function isCredentialType(value: number): value is CredentialType {
  return Object.values(CredentialType).includes(value as CredentialType);
}
