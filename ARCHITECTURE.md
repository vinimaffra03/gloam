# Gloam Architecture

## Product Boundary

Gloam is private proof-of-income for rental and credit eligibility. The first
buyer is a B2B verifier: proptech, tenant-screening platform, rental platform or
fintech workflow that only needs `income >= threshold`.

The credential layer is a future direction, not the MVP headline.

## Stack

- Monorepo: pnpm `9.12.3`, Node `>=22`.
- Web: Next.js App Router in `apps/web`.
- Issuer API: NestJS in `apps/api`.
- Domain: `@gloam/domain`, framework-free TypeScript.
- Contract: `@gloam/contract`, Compact/Midnight.
- Proof/read modes: `mock`, `localnet`, `lace` behind `CredentialBackend`.
- Tests: Vitest.
- Boundaries: ESLint `boundaries` plus `no-restricted-imports`.
- Gates: `corepack pnpm@9.12.3 verify`, `pnpm localnet:e2e`,
  `pnpm testnet:address`, and `pnpm testnet:balance` before
  `pnpm testnet:deploy`.

## Package Boundaries

- `packages/domain`: value objects, predicates, DTO schemas and domain errors.
  It must not import API, web, contract, Nest, Next, React or Midnight runtime.
- `packages/contract`: Compact contract, generated bindings, witnesses,
  simulator tests and read client. It must not import API or UI frameworks.
- `apps/api`: issuer service only. It signs attestations and exposes issuer
  public data. It must not generate holder proofs and must not import web code.
- `apps/web`: issuer, holder and verifier UI. Screens talk only to
  `CredentialBackend`; they must not import the Nest API.

## Backend Modes

| Mode | Purpose | Status |
|---|---|---|
| `mock` | Stable demo and product validation | Green |
| `localnet` | Real local Midnight proof through dev-holder routes | Green on 2026-07-11 after reset/deploy; typed verifier read confirmed threshold >= proof threshold |
| `lace` | Browser proof path through Lace / DApp connector | Implemented, not claimed live until preprod is verified |

## Process Rules

- Use `memory.md` as the source of product claims.
- Keep the MVP focused on proof-of-income.
- Do not claim "production ready", "testnet live", "Lace live" or "verifier
  never knows issuer" until the relevant harness proves it.
- Add tests with behavior changes, especially product claims, proof semantics
  and localnet/Lace guardrails.
- Do not edit Compact/contract behavior without a contract/domain test and a
  harness run.
- Keep generated ZK keys/zkir out of git; sync them into the web app with
  `scripts/sync-zk-assets.mjs`.

## Current Gates

- Mock/web gate: `corepack pnpm@9.12.3 --filter @gloam/web test`.
- Full gate: `corepack pnpm@9.12.3 verify`.
- Real local proof gate: `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e`;
  current localnet status is green on the local `undeployed` stack after
  `pnpm localnet:deploy` updated `.env.local`.
- Preprod address gate: `pnpm testnet:address` prints the faucet address without
  wallet sync.
- Preprod sync gate: `pnpm testnet:balance` must pass before any
  `pnpm testnet:deploy`; timeout or heap-guard exit keeps preprod blocked.
