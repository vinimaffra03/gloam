# Gloam Architecture

See [VISUAL_BLUEPRINT.md](./VISUAL_BLUEPRINT.md) for the complete visual map
of product actors, flows, layers, stack, business rules, data boundaries, and
MVP delivery status.

## Scope

Gloam validates one proptech hypothesis:
`monthly BRL income >= verifier threshold` can be proven without disclosing raw
income or source documents. The contract is deliberately specific, not a
general credential layer.

Protocol money is integer BRL centavos. `incomeMinor` and `thresholdMinor` are
`Uint<64>` values in Compact and decimal strings at JSON boundaries.

## Contract V1.1 Flow

1. The verifier creates a request with a fresh cryptographically random 32-byte
   `requestScope`.
2. The holder derives `claimKey = H(holderSecret, requestScope)`. A new scope
   creates a different claim key.
3. The issuer signs `[incomeMinor, claimCommitment(claimKey),
   credentialType, validUntil]`.
4. `proveIncomeAtLeast(requestScope, thresholdMinor)` verifies the registered
   provider key, signature, type `MONTHLY_INCOME_BRL`, and predicate.
5. The ledger inserts one request-scoped claim keyed by `claimKey`.

The public claim is exactly `claimKey`, `thresholdMinor`, `credentialType`,
`validUntil`, and `providerId`. Raw income, the holder secret, signature, and
source documents remain private. Provider identity and registry data may be
public.

Replay protection is claim/request scoped. There is no global holder key, PIN
scope, or highest-threshold state.

## Policy Boundary

Compact proves signed data and request-scoped replay; it does not have a trusted
wall clock or the product's revocation/request database. `validUntil` is an
exclusive Unix-seconds boundary, but the circuit can only require it to be
positive.

The verification API owns request metadata, expiry, revocation, token
authorization, active Supabase-session validation, membership isolation, and
final acceptance. Synthetic sandbox issuance is a development-only Ana fixture; it
is disabled by default and is not a production issuer-authentication model. It
signs the fixed Ana attestation before an atomic compare-and-set binds
`claimKey`; signer failure or a concurrent revoke leaves the request unbound.
The Sprint 3 `PublicClaimReader` port and Midnight infrastructure adapter:

- load the expected request by claim key;
- require exact equality for `claimKey`, `thresholdMinor`, `credentialType`,
  `validUntil`, and `providerId`;
- reject at `now >= validUntil` using server wall-clock time;
- require the provider to remain registered; and
- cap and deduplicate indexer reads, expiring a hung generation after twice the
  caller timeout so a later retry can replace it; and
- atomically persist the public result, observed network/contract/time, event,
  and terminal `verified` state.

A higher threshold is not a substitute for exact request metadata.

## Current Boundaries

- `packages/domain`: framework-free value objects and strict DTO schemas. It
  cannot import app, React, Next, Nest, or Midnight runtime code.
- `packages/contract`: Compact source, generated bindings, prover witnesses,
  typed reads, and simulator tests. It cannot import API or web code.
- `apps/api`: NestJS modular monolith with auth, private persistence,
  verification lifecycle, and the sandbox issuer. It never generates holder
  proofs.
- `apps/web`: `/demo` remains isolated; `/login` and `/verifier` use a
  server-only API client, while anonymous `/prove` uses holder-scoped product
  ports and memory-only proof state.

The current web `CredentialBackend`, its mock/localnet/Lace implementations,
Lace `localStorage`, and the local `dev-holder` routes are `/demo`-only tools.
They are never product architecture.

Product `/verifier`, `/prove`, Supabase persistence, magic-link authentication,
durable request state, expiry, revocation, proof submission, and API-owned chain
confirmation are implemented for localnet. Injected-wallet discovery and proof
adapters are implemented but remain unverified on public preprod.

The holder performs wallet/localnet readiness checks before deriving a secret
or requesting an attestation. Midnight proof adapters load only after that
preflight. The dev-only local proof route is same-origin, single-flight,
`undeployed`-only, time-bounded, and executes pinned local tooling with an
allowlisted environment.

After claim-key binding, a transient proof failure may retain the secret,
attestation, and proof client only in the open page's memory. `Retry proof`
reuses the same request claim. Success, explicit cancellation, navigation, and
unmount dispose the client and zero the secret. A reopened link has no such
private state and never claims that a transaction was submitted.

Product proof modes are explicit: `disabled`, development-only `localnet`, or
`wallet`. Production defaults to `disabled`. Wallet builds require public chain
configuration plus a hash-verified Compact artifact manifest; the common CI
build does not imply Lace/preprod readiness.

The private schema's RLS policies restrict access to the least-privileged API
capability role. They do not yet provide tenant-context row filtering for that
shared role. In the one-organization pilot, organization isolation is enforced
by authenticated membership and repository predicates. Tenant-context RLS is
a mandatory gate before multi-organization operation.

## TDD And Generated Code

- Begin a behavior change with a failing test in the owning package.
- Contract behavior needs compiled simulator tests; domain/wire behavior needs
  value-object and strict schema tests.
- Keep signature message order identical in Compact and every signer adapter.
- Do not hand-edit `packages/contract/src/managed`; regenerate it from Compact.
- After a Compact change, compile and test before localnet work:

```bash
pnpm --filter @gloam/contract test:compile
```

The compile wrapper runs the exact compiler at `COMPACT_BIN` when configured.
Otherwise it selects the version recorded in managed metadata through
`compact compile +<version>`, directly off Windows or through WSL on Windows.
It rejects output from any other compiler version.
Ignored proof assets are checked against the tracked source/bindings/artifact
manifest. The full product localnet harness always recompiles before deploy;
the smaller localnet harness refuses stale generated material.

## Validation Gates

- Compiled simulator tests: green for Contract V1.1.
- Contract V1.1 localnet: green on 2026-07-19 after clean reset/deploy and an
  exact typed metadata read from a real proof.
- Sprint 2 persistence/API: exercised against reset local Postgres by
  `pnpm supabase:test`.
- Sprint 2 browser flow: exercised through Mailpit magic links by
  `pnpm supabase:e2e` on desktop and mobile.
- Sprint 3 full product localnet: green on 2026-07-19 through
  `pnpm mvp:localnet:e2e`, including three requests, one anonymous real proof,
  API-owned exact claim read, atomic verification, and desktop/mobile QA.
- Post-review gate: 128 web tests, 57 API non-Postgres tests, 11 real Postgres
  integration tests, 27 tooling tests, and 21 desktop/mobile Playwright cases
  passed on Node `22.23.1`. One
  separate product localnet Playwright journey passed with a real proof; see
  `SPRINT3_1_QA.md`.
- Preprod: address derivation passes; wallet sync hits the controlled 1800 MB
  heap guard, so deploy/read remain blocked and unverified.
- Lace live flow: blocked/unverified.

Public preprod acceptance additionally requires a transaction ID as an
untrusted locator, finalized transaction data from `watchForTxData`, and an
exact contract/provider read at that finalized block hash. Until transaction
and block provenance are persisted and checked, API observation time is not a
finality claim.

The localnet E2E asserts exact claim metadata, not a greater-than-or-equal
threshold or historical holder state. Rerun it after every contract or binding
change before retaining green status.
