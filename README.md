# ◐ Gloam

**Private credentials, provable on demand — built on [Midnight](https://midnight.network).**

[![CI](https://github.com/vinimaffra03/gloam/actions/workflows/ci.yml/badge.svg)](https://github.com/vinimaffra03/gloam/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](./LICENSE)
[![Midnight](https://img.shields.io/badge/Midnight-Compact%200.23%20·%20midnight--js%204.1-8b7bf0)](https://docs.midnight.network)
[![Status](https://img.shields.io/badge/proofs-real%20ZK%20on%20localnet-3fbf87)](#whats-real-today)

Gloam lets people **prove facts about themselves without handing over the documents behind them**.
An **issuer** (employer, institution) signs a private fact about a **holder** — e.g. their income.
The holder then generates a **zero-knowledge proof of a predicate** — *"income ≥ R$ 5.000"* —
that any **verifier** (landlord, lender, platform) checks **on-chain**, without ever seeing the
underlying value, and without calling the issuer.

> **The privacy litmus test:** strip the privacy out of Gloam and there is no product left —
> you would just be showing the document. The entire value is *minimal disclosure*, and minimal
> disclosure only exists because of Midnight's programmable selective disclosure (`disclose()`
> over ZK-verified private state). This is not an app with privacy added; it is an app that
> **cannot exist without it**.

Our first credential — **ZK-verified proof of income** for rentals and loans — is literally one of
Midnight's own [Request for Startups](https://midnight.network/request-for-start-ups) ideas. The same
primitive extends to employment status, tenure, age, certifications, accredited-investor checks and
compliance attestations.

---

## How it works

```
  ISSUER                        HOLDER                          VERIFIER
  (employer)                    (employee)                      (landlord / lender)
     │                             │                                │
     │ signs [income, holderKey]   │                                │
     │ Schnorr over Jubjub         │                                │
     ├────────────────────────────▶│  income + signature stay       │
     │  income never stored,       │  in PRIVATE state              │
     │  never on-chain             │                                │
     │                             │ proves in-circuit:             │
     │                             │  · signature is valid          │
     │                             │  · income ≥ threshold          │
     │                             │ reveals ONLY the threshold     │
     │                             ├───────────────────────────────▶│
     │                             │        ZK proof on-chain       │ reads public ledger:
     │                             │                                │ "✓ income ≥ 5000"
     │                             │                                │ value: REDACTED
```

Enforced by the Compact circuit (see [PRIVACY.md](./PRIVACY.md) for the full model):

- The income value lives in **witness/private state** and never reaches the ledger or any transaction.
- The issuer's Schnorr/Jubjub signature is verified **inside the ZK circuit** — no self-attested income.
- Holder identity is **witness-derived and PIN-scoped** — rotating the PIN yields a fresh,
  unlinkable identity — and is never the wallet key.
- **Nullifiers** block proof replay; the public record keeps only the **highest proven bound**.
- Proofs are generated **client-side** (holder's machine / browser). The issuer API never proves.

## What's real today

Everything below is implemented and verified — not slideware:

| Layer | Status |
|---|---|
| **Compact contract** (`credential.compact`, lang 0.23 / compiler 0.31) | ✅ compiles, ZK keys generated, 6-test privacy spec green |
| **In-circuit issuer attestation** (Schnorr on Jubjub) | ✅ tampered income → proof rejected by the circuit |
| **Issuer API** (NestJS, clean architecture, issuer-only by design) | ✅ 6 tests |
| **Shared domain** (framework-free, Zod contracts) | ✅ 8 tests |
| **Web app** (Next.js App Router, 3 flows: issuer / holder / verifier) | ✅ 8 tests, production build |
| **Real ZK proofs on Midnight localnet** | ✅ `pnpm localnet:e2e` — proof accepted on-chain, income absent from ledger, replay blocked by nullifier |
| **Browser mode (Lace/DApp-connector)** | ✅ Midnight WASM runs in-browser (webpack asyncWebAssembly); verifier reads live on-chain state from the browser |
| **Testnet (preprod)** | 🔜 deploy runbook ready — gated on faucet funding |

Full workspace gate: `pnpm verify` → typecheck + lint (boundary-enforced) + **28 tests** + production build.

## Why Midnight — and nothing else

| Alternative | Why it fails here |
|---|---|
| Transparent chains (Ethereum, Solana, …) | Salary values would be public. Dead on arrival. |
| Zcash-style privacy coins | Hide values, but no programmable disclosure — you cannot *prove* "income ≥ X". |
| Anonymity mixers (Aztec, Tornado lineage) | The thesis is hiding *who*. Ours is proving *facts* while hiding *values*. |
| Web2 verifiable credentials | The credential carries the value, and verification phones home to the issuer. |

Midnight's rational-privacy model — private by default, **provable on demand** — is the only
substrate where Gloam's core mechanic exists.

## Monorepo

```
packages/
  contract/   Compact contract + privacy spec + typed read client   ← the core
  domain/     Framework-free domain: value objects, predicates, wire contracts
apps/
  api/        NestJS issuer service (signs attestations; never proves)
  web/        Next.js app — Issuer / Holder / Verifier flows
scripts/      localnet e2e, ZK asset sync, testnet runbooks
```

One UI, three interchangeable backends behind a single seam (`CredentialBackend`):

| Mode (`NEXT_PUBLIC_GLOAM_MODE`) | What it does | Needs |
|---|---|---|
| `mock` | Faithful in-memory replica of the contract semantics | nothing |
| `localnet` | **Real ZK proofs** via local dev-holder agent + proof server | Docker localnet |
| `lace` | Proofs **in the browser** via the Lace wallet connector | Lace + funded network |

## Quickstart

```bash
corepack enable
pnpm install
pnpm verify          # typecheck + lint + all tests + production build
```

Demo (mock mode — no chain needed):

```bash
pnpm --filter @gloam/web dev     # http://localhost:3000
```

Real proofs on localnet (Docker + deployed contract + `.env.local`, see
[packages/contract/README.md](./packages/contract/README.md)):

```bash
pnpm --filter @gloam/api build && node apps/api/dist/main.js   # issuer API
pnpm localnet:e2e                                              # headless proof flow
pnpm --filter @gloam/web dev                                   # UI in localnet mode
```

The Compact toolchain (WSL/Linux) is only needed to *recompile the circuit*; the repo ships the
generated bindings so it typechecks and tests from a clean clone.

## Roadmap

1. **Testnet (preprod) deploy** — runbook ready, pending faucet funding.
2. **Hosted demo** — web on Vercel, issuer API on Railway, Lace-mode proofs.
3. **Eligibility layer** — private credentials that *unlock on-chain actions*: rental escrow,
   under-collateralised lending, gated communities. The fundable "so what".
4. **More credential types** — employment, tenure, age, accreditation — same primitive, zero new circuits
   for threshold-style claims.

## Security & privacy

The full threat model, public/private data classification and enforced invariants live in
[PRIVACY.md](./PRIVACY.md). Key management in this repo is demo-grade by design and documented as
such; production issuers would use HSM-backed keys and authenticated issuance.

## License

[Apache-2.0](./LICENSE) — matching the Midnight ecosystem examples.
