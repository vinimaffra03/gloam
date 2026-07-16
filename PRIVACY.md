# Gloam Privacy Model

## Privacy Claim

Gloam Sprint 1 proves one fact for proptech:
`monthly BRL income >= verifier threshold`. It keeps exact income and source
documents out of the verifier-facing public claim.

Money at protocol boundaries is integer BRL centavos. Formatting reais is a UI
concern; `incomeMinor` and `thresholdMinor` never use floating point.

## Data Classification

The Contract V1.1 public claim contains exactly:

- `claimKey`, the request-specific 32-byte ledger key;
- `thresholdMinor`, the disclosed threshold in centavos;
- `credentialType`, currently only `MONTHLY_INCOME_BRL`;
- `validUntil`, an exclusive Unix-seconds timestamp; and
- `providerId`.

Provider identity is not a privacy guarantee. The provider identifier, public
key, registry changes, contract address, and transaction metadata may be
public.

The following stay outside the public claim and must not be disclosed to the
verifier or ledger:

- raw `incomeMinor`;
- the holder secret;
- the issuer signature; and
- payslips, bank statements, payroll files, and other source documents.

"Private" does not mean hidden from the issuer at issuance. The issuer must
validate and sign the income, then minimize retention. Source documents are not
contract inputs and should not enter the proof or verifier path.

## Request Isolation

Every verification request must use a fresh cryptographically random 32-byte
`requestScope`. The holder combines it with a private secret to derive a
different `claimKey`. The issuer signs the commitment of that claim key, so an
attestation for one request cannot be moved to another request without failing
signature verification.

The signature binds exactly `incomeMinor`, claim commitment, credential type,
and `validUntil`. The provider ID selects the registered public key used to
verify that signature and is disclosed in the public claim.

Replay protection applies to one claim/request. A replay of the same claim is
rejected, while a separate request receives a separate claim key. There is no
PIN-derived public identity, holder-global record, or highest-threshold claim.

## Expiry And Revocation

The circuit checks signature integrity, provider registration at proof time,
positive validity, the income predicate, and per-request replay. It cannot know
server wall-clock time, and removing a provider does not erase an already
recorded public claim.

The product verification API must fail closed by:

- matching `claimKey`, `thresholdMinor`, `credentialType`, `validUntil`, and
  `providerId` exactly to the intended stored request;
- rejecting when server time is at or past `validUntil`; and
- checking current provider/attestation revocation before accepting the claim.

These API checks and their persistence are Sprint 2/3 work and are not
implemented in Sprint 1.

## Trust And Limits

- The issuer is trusted to attest real income. ZK proves a statement about the
  signed value, not the truth of payroll data.
- A malicious or compromised issuer can sign false data.
- Public transaction metadata and repeated provider use can still reveal
  operational patterns.
- Endpoint security, authenticated issuance, consent, retention, auditing, and
  key custody remain product responsibilities.
- Gloam does not make rental or credit decisions and makes no compliance claim.

## Demo Boundary

The existing web `CredentialBackend`, mock/localnet/Lace implementations, Lace
`localStorage`, and local `dev-holder` routes are `/demo`-only. Browser
`localStorage` is not acceptable product custody, and the dev-holder process is
not a product proving service.

Product `/verifier` and `/prove` routes, Supabase, authentication, encrypted
holder storage, durable request/revocation state, and policy enforcement are
planned for Sprint 2/3 and are not implemented. Preprod and the Lace live path
remain blocked/unverified.
