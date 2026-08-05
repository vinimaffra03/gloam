# Gloam

Private proof of monthly BRL income for proptech eligibility, built on
[Midnight](https://midnight.network).

## MVP Hypothesis

Gloam validates one narrow hypothesis: a proptech verifier can check
`monthly BRL income >= its threshold` without receiving the applicant's exact
income or source documents.

This is not a general credential product. Contract V1.1 supports one credential
type, `MONTHLY_INCOME_BRL` (code `1`), and one predicate.

All money at protocol boundaries is a non-negative integer number of centavos.
For example, R$6,000.00 is `600000`; the fields are `incomeMinor` and
`thresholdMinor`. Big integers cross JSON boundaries as decimal strings.

## Contract V1.1

1. A verification request gets a fresh, cryptographically random 32-byte
   `requestScope`. It must never be reused.
2. The holder derives a different public `claimKey` from the holder secret and
   that `requestScope`.
3. The issuer signs exactly `incomeMinor`, the commitment of `claimKey`, the
   credential type, and `validUntil`.
4. The holder proves that the signed monthly income is at least the requested
   `thresholdMinor`.
5. The contract records one claim for that request.

The public claim record contains exactly:

- `claimKey`
- `thresholdMinor`
- `credentialType`
- `validUntil`
- `providerId`

Raw income, the holder secret, the issuer signature, and source documents are
not in the public claim. Provider identity is not promised to be anonymous:
`providerId`, provider keys, and registry activity may be public.

Replay protection is per claim/request. Reusing the same request is rejected;
the same holder may prove the same threshold for a separate request with a new
scope and claim key. There is no global holder record and no "highest threshold"
behavior.

`validUntil` is an issuer-signed, exclusive Unix-seconds boundary. The circuit
checks that it is positive, but a circuit has no trustworthy wall clock. The
product verification API must reject expired or revoked claims and require
exact equality with the expected `claimKey`, `thresholdMinor`,
`credentialType`, `validUntil`, and `providerId`.

## Status

| Surface | Current truth |
|---|---|
| Contract V1.1 generated contract and simulator | Compiled simulator tests are green |
| API | NestJS request lifecycle with active Supabase-session checks, private Postgres, and bounded API-owned Midnight reads |
| Contract V1.1 localnet | Green on 2026-07-19 after clean reset, deploy, product proof, exact API read, replay rejection, and atomic `Verified` transition |
| Preprod and Lace live flow | Blocked and unverified |
| Product `/login` and `/verifier` | Implemented for an invited local pilot operator |
| Product `/prove` and chain confirmation | Implemented and browser-tested in localnet; injected-wallet adapter implemented but not claimed live |
| Supabase auth and persistence | Local-only, reproducible, and browser/integration tested; hosted setup is not claimed |
| Synthetic Ana issuer | Explicit local-development sandbox only; disabled by default and in non-development runtimes |

The existing web `CredentialBackend`, mock/localnet/Lace implementations, Lace
`localStorage`, and local `dev-holder` routes support `/demo` only. They are
demo harnesses, never the product architecture or production storage model.

## Repository

```text
packages/
  contract/   Contract V1.1, generated bindings, witnesses, simulator tests
  domain/     Framework-free value objects and strict wire schemas
apps/
  api/        Modular issuer and verification-request service
  web/        Landing, /demo, verifier portal, and anonymous holder flow
scripts/      Supabase, localnet, and preprod development harnesses
supabase/     Local config and private-schema migrations
```

Start with the [visual product blueprint](./VISUAL_BLUEPRINT.md) for the product
flow, data boundaries, business rules, stack, architecture, and MVP delivery
map. See [ARCHITECTURE.md](./ARCHITECTURE.md) for engineering rationale and
[PRIVACY.md](./PRIVACY.md) for the public/private data model. `memory.md` is the
source of truth for claims and validation status. The latest measured hardening
evidence is in [SPRINT3_1_QA.md](./SPRINT3_1_QA.md).

## Build And Test

```bash
corepack enable
pnpm install
pnpm test:tooling
pnpm --filter @gloam/contract test
pnpm verify
pnpm midnight:artifact-preflight
pnpm --filter @gloam/web build:wallet
pnpm supabase:test
pnpm supabase:e2e
pnpm mvp:localnet:e2e
```

After a Compact change, compile before accepting simulator results:

```bash
pnpm --filter @gloam/contract test:compile
```

The compile script is Windows-safe and requires the exact compiler version in
the managed metadata (`0.31.0` today). It uses `COMPACT_BIN` when set; otherwise
it asks the Compact toolchain manager for `compact compile +0.31.0`, directly on
non-Windows systems or through WSL on Windows. The generated contract must not
be hand-edited. Ignored proof keys/ZKIR are always recompiled by the full
product localnet harness. `packages/contract/compact-artifacts.manifest.json`
tracks hashes for the Compact source, generated bindings, compiler version, and
expected proof assets. `pnpm localnet:e2e` and
`pnpm midnight:artifact-preflight` fail when local generated material does not
match that manifest. The common web build does not claim wallet readiness; the
strict `build:wallet` command requires and copies only verified assets.

Local proof tooling executes the pinned `midnight-wallet-cli@0.4.1` package
through Node with an allowlisted child environment. It never downloads
`@latest` during a proof. Legacy `/demo` holder routes additionally require an
explicit development flag, `undeployed`, and a loopback same-origin request.
The local Supabase stack uses ports `44321-44324` to avoid Windows/Hyper-V
dynamic exclusions around the usual `5432x` range.

Behavior changes start with a failing domain or contract test. Keep
`packages/domain` framework-free, keep proving out of the issuer API, and run a
fresh localnet redeploy/regression before changing the localnet status.

## Compliance Boundary

Gloam proves a cryptographic predicate; it does not make a rental decision.
Verifiers remain responsible for consent, permissible purpose, retention,
adverse-action workflows, revocation policy, and applicable law.

## License

[Apache-2.0](./LICENSE)
