# Gloam

**Private proof-of-income for rental and credit eligibility, built on
[Midnight](https://midnight.network).**

[![CI](https://github.com/vinimaffra03/gloam/actions/workflows/ci.yml/badge.svg)](https://github.com/vinimaffra03/gloam/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](./LICENSE)
[![Midnight](https://img.shields.io/badge/Midnight-Compact%200.23%20%7C%20midnight--js%204.1-8b7bf0)](https://docs.midnight.network)
[![Status](https://img.shields.io/badge/demo%20mock-green-3fbf87)](#whats-real-today)
[![Localnet](https://img.shields.io/badge/localnet%20e2e-green-3fbf87)](#whats-real-today)

Gloam lets a renter or borrower prove they meet an income requirement without
sharing payslips, bank statements, salary history, or raw employer documents.
The first customer is a B2B verifier: proptech, tenant-screening platform,
rental platform, fintech lender, or underwriting workflow that only needs the
predicate `income >= threshold`.

The broader private credential layer is the long-term direction. The MVP wedge
is intentionally narrower: private proof-of-income for rental and credit
eligibility.

## Demo Story

Ana wants to rent a R$2,000 apartment. The platform requires income >= R$6,000.
An employer/payroll issuer signs Ana's income privately. Ana generates a
zero-knowledge proof that the threshold is met, and the verifier reads the
public result without collecting the source document or raw income.

Provider identifiers or public keys may be visible depending on deployment. The
privacy promise is about the raw credential value and source documents, not
issuer anonymity.

## How It Works

```text
ISSUER                         HOLDER                         VERIFIER
employer/payroll               renter/borrower                rental/credit platform
     |                              |                              |
     | signs income + holder key    |                              |
     |----------------------------->|                              |
     |                              | proves income >= threshold   |
     |                              |----------------------------->|
     |                              |                              | reads:
     |                              |                              | income >= R$6,000
     |                              |                              | raw income: redacted
```

Enforced by the Compact circuit:

- The income value lives in witness/private state and never reaches the ledger.
- The issuer's Schnorr/Jubjub signature is verified inside the ZK circuit.
- Holder identity is witness-derived and PIN-scoped, not the wallet key.
- Nullifiers block replay of the same holder/threshold proof.
- The public record keeps the highest proven bound per holder.
- Proof generation is client-side in the production path. The issuer API signs
  attestations; it does not prove.

## What's Real Today

| Layer | Status |
|---|---|
| Compact contract | Compiles, ZK keys generated, privacy spec green |
| In-circuit issuer attestation | Tampered income is rejected by the circuit |
| Issuer API | NestJS service signs attestations; it is not a prover |
| Shared domain | Framework-free value objects, predicates, errors and DTOs |
| Web app | Next.js App Router with issuer, holder and verifier flows |
| Mock demo | Green for the Ana rental story, including replay, below-threshold, missing-attestation and verifier no-proof states |
| Localnet harness | Green on 2026-07-11 after `pnpm localnet:deploy` and `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e`; typed verifier read confirmed a threshold at least as high as the proof |
| Lace/browser path | Implemented; guardrail tests cover missing env, missing attestation and progress listener behavior |
| Preprod | Tooling exists through `@midnight-ntwrk/wallet-sdk`; public deploy is blocked until funding/sync validation succeeds |

Full workspace gate:

```bash
corepack pnpm@9.12.3 verify
```

## Why Midnight

| Alternative | Why it fails here |
|---|---|
| Transparent chains | Raw salary would be public. Dead on arrival for rental or credit checks. |
| Privacy coins | They hide values, but do not give an app a programmable proof that `income >= threshold`. |
| Web2 credentials | The verifier still collects or calls back around data-rich documents. |

Gloam needs programmable selective disclosure: a holder proves a predicate about
private state, and the application reveals only the predicate result.

## Monorepo

```text
packages/
  contract/   Compact contract + privacy spec + typed read client
  domain/     Framework-free domain: value objects, predicates, wire contracts
apps/
  api/        NestJS issuer service
  web/        Next.js issuer / holder / verifier flows
scripts/      localnet e2e, ZK asset sync, testnet tooling
```

Architecture and process live in [ARCHITECTURE.md](./ARCHITECTURE.md). The
current demo video/pitch script lives in [DEMO_PITCH.md](./DEMO_PITCH.md).

One UI, three interchangeable backends behind `CredentialBackend`:

| Mode (`NEXT_PUBLIC_GLOAM_MODE`) | What it does | Needs |
|---|---|---|
| `mock` | In-memory replica of contract semantics | Nothing |
| `localnet` | Real ZK proofs via local dev-holder agent + proof server | Docker localnet |
| `lace` | Browser proof path via the Lace wallet connector; not claimed live until preprod is verified | Lace + funded network |

## Quickstart

```bash
corepack enable
pnpm install
corepack pnpm@9.12.3 verify
```

Mock demo:

```bash
pnpm --filter @gloam/web dev
```

Localnet proof flow:

```bash
pnpm localnet:reset      # full Docker localnet reset + funded deploy + provider 1 registration
pnpm localnet:deploy     # deploy again against a running localnet and update .env.local
pnpm --filter @gloam/api build
node apps/api/dist/main.js
GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e
```

Only claim localnet green for the environment where this command completes and
the verifier read confirms the recorded threshold. Last validated localnet
status on 2026-07-11 was green for the local `undeployed` stack: contract
`3e1b0cf41029f5f3826d35cca0deb19c46553455cb5eba01048acc57fcb763ca`.
Latest final run proved threshold `6957`; typed verifier threshold was `6957`,
which is valid because the contract keeps the highest proven bound.
The localnet was torn down after validation; run `pnpm localnet:reset` to
recreate and redeploy it before another localnet demo.
`localnet:reset/deploy` defaults to a `100000` NIGHT local airdrop and requires
at least `10` DUST before deploy; override with `GLOAM_LOCALNET_AIRDROP_NIGHT`
and `GLOAM_LOCALNET_MIN_DUST` only for debugging.

Preprod status:

```bash
pnpm testnet:address
pnpm testnet:balance
pnpm testnet:deploy
```

Run `testnet:address` to print the faucet address without wallet sync. Run
`testnet:balance` before deploy; timeout or heap-guard exit means preprod is
still blocked. On 2026-07-11, `testnet:balance` aborted cleanly through the
1800MB heap guard before wallet sync completed. Do not claim "testnet live"
until a public preprod contract address is deployed and verified.

## Compliance Boundary

Gloam is not a tenant-screening platform, credit decision engine, or consumer
reporting agency. Verifiers remain responsible for consent, permissible purpose,
adverse-action workflows, retention policy, and applicable compliance duties.

## Security & Privacy

The threat model and public/private data classification live in
[PRIVACY.md](./PRIVACY.md). Demo key management is intentionally demo-grade;
production issuers would need authenticated issuance and managed key custody.

## License

[Apache-2.0](./LICENSE)
