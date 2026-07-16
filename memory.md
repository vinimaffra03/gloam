# Gloam Memory

This file is the source of truth for product claims and validation status.

## Product Hypothesis

Sprint 1 validates one hypothesis: a proptech verifier can check
`monthly BRL income >= verifier threshold` without collecting raw income or
source documents.

- Buyer: proptech or tenant-screening verifier.
- Holder: renter or applicant.
- Issuer: a trusted payroll/income source.
- Credential: `MONTHLY_INCOME_BRL` only.
- Predicate: `incomeMinor >= thresholdMinor` only.
- Protocol money: integer BRL centavos. R$6,000.00 is `600000`.

Do not position Sprint 1 as a general credential layer, credit product, or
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
providers/attestations. It must not accept a merely higher threshold or a claim
from a different request, type, validity, or provider.

## Current Status

Allowed claims:

- Contract V1.1 compiled simulator tests are green.
- The Sprint 1 issuer API signs the four-field message and exposes its public
  provider key.
- Domain types enforce centavos, one credential type, 32-byte scopes/keys, and
  strict public/private DTO boundaries.
- Contract V1.1 localnet is green on 2026-07-15. A clean reset/deploy registered
  provider `1`, and `pnpm localnet:e2e` generated a real proof and matched the
  exact typed claim metadata on contract
  `9eb4025305b363153c80636fde7b2dd87fa1f7ccf1dc59522244e6454aca2771`.
- Preprod and the Lace live path remain blocked/unverified.

Prohibited claims:

- No "preprod live", "testnet live", or "Lace live" until a public deployment
  and browser verification pass.
- No "production ready".
- No claim that `/verifier`, `/prove`, Supabase, product auth, or product
  persistence exists. Those are Sprint 2/3 work.
- No PIN-based identity, global holder record, or highest-threshold semantics.
- No issuer anonymity claim; `providerId` and provider keys may be public.
- No legal, tenant-screening, credit-approval, or document-replacement claim.

Historical localnet results for earlier contract semantics do not validate
Contract V1.1 and must not be reused as current evidence.

## Demo Boundary

The existing `CredentialBackend`, mock/localnet/Lace implementations, Lace
`localStorage`, and `dev-holder` routes exist for `/demo` only. They are never
the product architecture, custody model, authentication model, or persistence
model.

Product `/verifier` and `/prove` flows, Supabase-backed request state,
authentication, durable persistence, revocation state, and verifier policy
checks are Sprint 2/3 and are not implemented.

## TDD And Boundaries

- Start behavior changes with a failing test at the owning boundary.
- Contract semantics require compiled simulator coverage; wire semantics require
  domain schema/value-object coverage.
- Compile generated bindings after Compact changes; never patch generated
  contract files by hand.
- On Windows, `pnpm --filter @gloam/contract compact` uses `COMPACT_BIN` when
  provided or invokes `compact` through WSL.
- `packages/domain` stays framework-free.
- `packages/contract` does not depend on app frameworks.
- `apps/api` is an issuer service in Sprint 1 and must not prove for holders.
- `/demo` tooling must not leak into the Sprint 2/3 product boundary.

Current gates:

```bash
pnpm --filter @gloam/domain test
pnpm --filter @gloam/contract test
pnpm --filter @gloam/api test
pnpm --filter @gloam/contract test:compile  # required after Compact changes
```

Localnet is claimable only for a fresh Contract V1.1 deployment followed by
`GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e` with exact public metadata
checks passing. That gate passed locally on 2026-07-15; rerun it after any
contract or generated-binding change.
