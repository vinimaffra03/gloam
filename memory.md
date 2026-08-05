# Gloam Memory

This file is the source of truth for product claims and validation status.

## Product Hypothesis

The MVP validates one hypothesis: a proptech verifier can check
`monthly BRL income >= verifier threshold` without collecting raw income or
source documents.

- Buyer: proptech or tenant-screening verifier.
- Holder: renter or applicant.
- Issuer: a trusted payroll/income source.
- Credential: `MONTHLY_INCOME_BRL` only.
- Predicate: `incomeMinor >= thresholdMinor` only.
- Protocol money: integer BRL centavos. R$6,000.00 is `600000`.

Do not position the MVP as a general credential layer, credit product, or
decision engine.

## Contract V1.1 Truth

- Every verification request has a fresh random 32-byte `requestScope`.
- A holder secret plus that scope derives a different 32-byte `claimKey` for
  each request.
- The issuer signature binds `[incomeMinor, claimCommitment,
  credentialType, validUntil]` in that order.
- The supported credential type is code `1`, `MONTHLY_INCOME_BRL`.
- `validUntil` is an exclusive Unix timestamp in seconds.
- A successful public claim exposes only `claimKey`, `thresholdMinor`,
  `credentialType`, `validUntil`, and `providerId`.
- Raw income, holder secret, issuer signature, and source documents stay
  outside the public claim.
- Provider identity may be public; never promise issuer anonymity.
- Replay protection is per claim/request. A separate request uses a separate
  claim key and can prove the same threshold again.
- There is no holder-global claim and no highest-threshold accumulator.

The circuit verifies registration, signature integrity, credential type,
positive validity, the income predicate, and per-request replay. It cannot
enforce current time or off-chain revocation.

The product verification API must compare all public claim metadata exactly to
the stored request expectation, reject `now >= validUntil`, and reject revoked
requests or providers. Attestation-level revocation is not part of the MVP. It
must not accept a merely higher threshold or a claim
from a different request, type, validity, or provider. Synthetic sandbox issuance signs
first and then atomically binds the request `claimKey`; signer failure and
concurrent state changes fail closed. It is a local fixture, not an authenticated
payroll channel, and is disabled by default and outside development/test.

## Current Status

Allowed claims:

- Contract V1.1 compiled simulator tests are green.
- The Sprint 1 issuer API signs the four-field message and exposes its public
  provider key.
- Domain types enforce centavos, one credential type, 32-byte scopes/keys, and
  strict public/private DTO boundaries.
- Contract V1.1 localnet was revalidated on 2026-08-04. A clean reset/deploy
  registered provider `1`, and `pnpm localnet:e2e` generated a real proof and matched the
  exact typed claim metadata on contract
  `5a3fd7c549e862a78ed0122f2946c6a99d5d7d1ac4998be27d9bcaaab7d2ebdc`.
- Preprod and the Lace live path remain blocked/unverified. On 2026-07-19,
  `testnet:address` succeeded, while `testnet:balance` stopped cleanly at the
  1800 MB heap guard before wallet sync completed. No deploy was attempted.
- Sprint 2 adds local Supabase Auth and private Postgres persistence, an invited
  verifier portal at `/verifier`, request creation/list/detail/revocation, and
  holder-token-scoped sandbox issuance. Product browser and database gates run
  through `pnpm supabase:e2e` and `pnpm supabase:test`.
- Sprint 3 was revalidated in localnet on 2026-08-04. `pnpm mvp:localnet:e2e`
  created three verifier requests, opened one one-time holder link anonymously,
  generated a real Contract V1.1 proof, and let the API independently read and
  atomically accept the exact claim on contract
  `5a3fd7c549e862a78ed0122f2946c6a99d5d7d1ac4998be27d9bcaaab7d2ebdc`.
- Product `/prove`, memory-only holder state, one-time link handoff, API-owned
  completion, and the injected Midnight wallet adapter are implemented. Only
  the localnet adapter has passed the full product journey.
- Post-review gates are green locally on Node `22.23.1`: 22 domain, 10 contract,
  57 API non-Postgres, 11 Postgres integration (68 through `supabase:test`),
  128 web, 27 tooling,
  21 desktop/mobile browser cases, and one separate real-product localnet
  journey. The `/prove` production First Load JS is 127 kB.
- Bearer JWTs require a live `auth.sessions` row, public chain reads time out,
  concurrent reads stay deduplicated within a bounded generation and hung
  generations can be replaced, production uses a
  least-privileged `gloam_api` role, and accepted results require observed
  network, contract address, and application observation time.
- Post-merge security follow-up fixes keep legacy demo proving on the pinned
  local CLI with an allowlisted environment and explicit loopback guards;
  wallet cancellation is rechecked before submission; bound proof retries stay
  memory-only; production transport is HTTPS-only; and Compact source,
  bindings, compiler, and ignored proof assets are tied by a tracked manifest.
- This is a technically validated local MVP. Customer willingness to pay and
  an independent proptech pilot remain unvalidated.

Prohibited claims:

- No "preprod live", "testnet live", or "Lace live" until a public deployment
  and browser verification pass.
- No "production ready".
- No claim that hosted Supabase, a public preprod contract, or a live Lace proof
  exists. Those remain Sprint 4 publication work.
- No PIN-based identity, global holder record, or highest-threshold semantics.
- No issuer anonymity claim; `providerId` and provider keys may be public.
- No legal, tenant-screening, credit-approval, or document-replacement claim.
- No claim that the holder-token sandbox endpoint is a real issuer or payroll
  authentication boundary.
- No claim that current RLS provides database-enforced multi-tenant isolation;
  repository membership predicates own isolation for the one-organization
  pilot.
- No chain-finality claim until preprod completion verifies the transaction and
  exact contract state at its finalized block hash.

Historical localnet results for earlier contract semantics do not validate
Contract V1.1 and must not be reused as current evidence.

## Demo Boundary

The existing `CredentialBackend`, mock/localnet/Lace implementations, Lace
`localStorage`, and `dev-holder` routes exist for `/demo` only. They are never
the product architecture, custody model, authentication model, or persistence
model.

Product `/verifier`, `/prove`, Supabase-backed request state, authentication,
durable persistence, expiry, revocation, sandbox attestation, holder proof
submission, and API-owned Midnight confirmation are implemented. The product
localnet route is dev-only and refuses any network except `undeployed`.

## TDD And Boundaries

- Start behavior changes with a failing test at the owning boundary.
- Contract semantics require compiled simulator coverage; wire semantics require
  domain schema/value-object coverage.
- Compile generated bindings after Compact changes; never patch generated
  contract files by hand.
- On Windows, `pnpm --filter @gloam/contract compact` uses `COMPACT_BIN` when
  provided or selects the managed metadata version through
  `compact compile +<version>` in WSL.
- `packages/domain` stays framework-free.
- `packages/contract` does not depend on app frameworks.
- `apps/api` is a modular issuer and verification service; it must not prove for
  holders or trust browser-submitted verification outcomes.
- `/demo` tooling must not leak into the Sprint 2/3 product boundary.
- Production product proof mode defaults to `disabled`; `wallet` requires the
  strict artifact/configuration build, and `localnet` is development-only.

Current gates:

```bash
pnpm --filter @gloam/domain test
pnpm --filter @gloam/contract test
pnpm --filter @gloam/api test
pnpm test:tooling
pnpm midnight:artifact-preflight
pnpm supabase:test
pnpm supabase:e2e
pnpm mvp:localnet:e2e
pnpm --filter @gloam/contract test:compile  # required after Compact changes
```

Localnet is claimable only for a fresh Contract V1.1 deployment followed by
`GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e` with exact public metadata
checks passing. That gate passed locally on 2026-07-19; rerun it after any
contract or generated-binding change.
