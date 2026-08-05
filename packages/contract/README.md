# @gloam/contract

Contract V1.1 proves one statement for the Gloam proptech MVP:
`monthly BRL income >= verifier threshold`.

It is not a general credential primitive. The only supported credential is
`MONTHLY_INCOME_BRL` (Compact code `1`).

## Protocol Types

| Name | Type | Meaning |
|---|---|---|
| `incomeMinor` | `Uint<64>` | Private monthly BRL income in centavos |
| `thresholdMinor` | `Uint<64>` | Public verifier threshold in centavos |
| `requestScope` | `Bytes<32>` | Fresh random value unique to one request |
| `claimKey` | `Bytes<32>` | Request-specific public ledger key |
| `validUntil` | `Uint<64>` | Exclusive Unix-seconds validity boundary |
| `providerId` | `Uint<16>` | Public provider registry identifier |

Protocol money is always integer centavos. R$6,000.00 is `600000`, never a
floating-point or decimal-reais value.

## Request And Signature Binding

The product must generate a cryptographically random 32-byte `requestScope` for
every request and never reuse it. The circuit derives:

```text
claimKey = deriveClaimKey(holderSecret, requestScope)
claimCommitment = claimCommitment(claimKey)
```

A different request scope produces a different claim key. The issuer's
Schnorr/Jubjub signature binds this four-field message in order:

```text
[incomeMinor, claimCommitment, credentialType, validUntil]
```

`providerId` selects the registered public key used for in-circuit verification
and is included in the resulting public claim.

## Public And Private State

One successful request inserts a `provenClaims[claimKey]` record containing
exactly:

- `thresholdMinor`
- `credentialType`
- `validUntil`
- `providerId`

Together with the map key, the verifier-facing public claim is `claimKey`,
`thresholdMinor`, `credentialType`, `validUntil`, and `providerId`.

Raw `incomeMinor`, holder secret, issuer signature, and source documents remain
private and are not stored in `provenClaims`. Provider identity, public keys,
and registry activity may be public.

## Replay, Expiry, And Revocation

The nullifier and claim insertion are keyed to one request claim. Replaying the
same request is rejected. A new request scope creates a new claim key, so the
same holder may prove the same threshold for another request. There is no
holder-global state or highest-threshold accumulator.

The circuit requires `validUntil > 0`; it cannot enforce current wall-clock
time. Provider removal prevents future proofs with that registry entry but does
not erase an existing claim. The product API must enforce wall-clock expiry,
current revocation, and exact equality with all expected public claim metadata.
That API is Sprint 2/3 and is not implemented here.

## Files

- `src/credential.compact`: Contract V1.1 circuits and ledger state.
- `src/schnorr.compact`: Schnorr/Jubjub verification used in-circuit.
- `src/witnesses.ts`: prover-private income, signature, validity, and secret.
- `src/client.ts`: claim derivation and typed public claim reads.
- `src/test/`: generated-contract simulator and Contract V1.1 behavior tests.
- `src/managed/credential/`: generated compiler output; never hand-edit it.

## Compile And Test

```bash
pnpm --filter @gloam/contract compact
pnpm --filter @gloam/contract test
```

For a Compact behavior change, use the compile-and-test gate:

```bash
pnpm --filter @gloam/contract test:compile
```

`scripts/compile-compact.mjs` is the supported wrapper:

- If `COMPACT_BIN` is set, it executes that exact compiler path.
- Otherwise it selects the managed compiler recorded in generated metadata
  with `compact compile +<version>`.
- On non-Windows systems, it invokes the Compact toolchain manager directly.
- On Windows without `COMPACT_BIN`, it maps the checkout to `/mnt/<drive>/...`
  and invokes the same managed compiler through `wsl.exe`.

Example explicit compiler selection in PowerShell:

```powershell
$env:COMPACT_BIN = 'C:\path\to\compact.exe'
pnpm --filter @gloam/contract compact
```

Write the failing simulator test first, edit Compact source, regenerate the
managed contract, then rerun the test. Signature message changes also require
matching signer/domain tests. Do not treat stale generated bindings as proof of
the source contract.

## Validation Status

- Contract V1.1 compiled simulator tests: green.
- Contract V1.1 localnet: green on 2026-07-15 after clean reset/deploy, provider
  registration, a real proof, and exact typed claim metadata validation.
- Preprod deployment: blocked/unverified.
- Lace live proof/read: blocked/unverified.

Historical localnet addresses and results from earlier semantics do not validate
Contract V1.1. `pnpm localnet:e2e` must read the request claim and match all
public metadata exactly after every contract change before localnet remains
green.

The existing `CredentialBackend`, Lace `localStorage`, and local `dev-holder`
integrations elsewhere in the repo are `/demo`-only and are never product
architecture. Product `/verifier`, `/prove`, Supabase, auth, and persistence are
Sprint 2/3 and are not implemented.
