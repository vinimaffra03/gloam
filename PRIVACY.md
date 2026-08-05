# Gloam Privacy Model

## Privacy Claim

Gloam proves one fact for proptech:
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

The product verification API fails closed by:

- matching `claimKey`, `thresholdMinor`, `credentialType`, `validUntil`, and
  `providerId` exactly to the intended stored request;
- rejecting when server time is at or past `validUntil`; and
- requiring the provider to remain registered before accepting the claim.

Private request persistence, token hashing, membership isolation, expiry, and
revocation are implemented. Sandbox issuance signs before atomically binding
`claimKey`, so signer failure cannot leave a request stuck and a concurrent
revoke or conflicting key fails closed. Sprint 3 adds exact API-owned chain
comparison and an atomic public-result/event/`verified` transition. The MVP does
not claim attestation-level revocation; request revocation and the public
provider registry are the supported controls.

The Ana sandbox endpoint is available only with an explicit development/test
flag and is always disabled in non-development runtimes. A holder token is not
real issuer authentication: production issuance still requires a separate,
authenticated payroll/employer boundary.

Accepted verification results store only public observation provenance:
Midnight network, contract address, and application observation time. This is
not a chain block timestamp or finality assertion. Chain reads are time-bounded;
timeouts fail closed and never turn a request into `verified`. Hung reads are
discardable after a bounded generation lifetime, so they cannot permanently
poison retries in the API process.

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

Product `/login`, `/verifier`, and anonymous `/prove`, local Supabase
authentication, private request persistence, memory-only holder state, and
API-owned chain confirmation are implemented and localnet-tested. The dev-only
localnet prover refuses non-`undeployed` networks. Hosted Supabase, public
preprod, and Lace live remain blocked/unverified.

After a request claim is bound, a transient proof failure can be retried only
while the same page remains open. Secret, attestation, and proof client stay in
memory for that retry and are never persisted. Reloading or reopening the link
loses that state and requires a new verification request when no public claim
exists.

The current private-schema RLS is a database privilege boundary for the API
role, not tenant-context row isolation. Authenticated membership and repository
queries own organization isolation for the single-organization pilot. Gloam
must add tenant-context RLS before claiming multi-organization defense in
depth.

Current result provenance records an API observation, not finalized chain
provenance. Public preprod verification remains blocked until the API validates
the submitted transaction at its finalized block and stores the transaction
and block identifiers.

Playwright traces, videos, automatic failure screenshots, auth storage, private
URLs, and raw authorization values are disabled, deleted, or sanitized by the
E2E harness. Explicit QA screenshots are taken only after the one-time holder
link has left the rendered verifier page.
