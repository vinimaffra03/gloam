# Sprint 3.1 QA: Security And Reproducibility

Revalidated after the post-merge code review on 2026-08-04 with Node
`22.23.1`, pnpm `9.12.3`, Docker Desktop, Supabase local, and a freshly reset
Midnight `undeployed` network.

## Result

- `pnpm verify`: passed, including source boundaries, typechecks, lint, and
  production web/API builds.
- Domain: 22 tests passed.
- Contract: 10 tests passed.
- API: 57 non-Postgres tests passed in `pnpm verify`; `pnpm supabase:test`
  passed 68/68, including 11 real Postgres integration cases after reset.
- Web: 128 tests passed.
- Tooling: 27 tests passed.
- `pnpm supabase:e2e`: 21/21 desktop/mobile auth, verifier, adverse-path,
  privacy, basic semantic, keyboard, and overflow cases passed with sanitized
  reporting. This is not a full WCAG or screen-reader audit.
- `pnpm mvp:localnet:e2e`: passed after clean reset/deploy; three requests were
  created and one separate anonymous real-product holder proof became
  API-confirmed `Verified`.
- `pnpm localnet:e2e`: passed with exact typed metadata, exact Compact replay
  rejection, and identical typed ledger snapshots before and after replay.
- Compact artifact preflight: passed against managed compiler metadata `0.31.0`.

The final localnet contract was
`5a3fd7c549e862a78ed0122f2946c6a99d5d7d1ac4998be27d9bcaaab7d2ebdc`.
This address is local evidence, not a public deployment.

## Hardening

- Pinned `midnight-wallet-cli@0.4.1`; proof processes use an allowlisted
  environment and never execute `npx ...@latest`.
- Restricted legacy dev-holder routes to explicit development, `undeployed`,
  loopback, same-origin operation; private witness output is never reported.
- Wallet proof sessions recheck cancellation around approval and immediately
  before submission. Recoverable post-bind failures reuse the same in-memory
  claim key; terminal failures, cancellation, and unmount zero private state.
- Added production HTTPS validation, secure Supabase cookies, HSTS, expiring
  chain-read generations, canonical bare-token redaction, and safe date bounds.
- Added Compact compiler/version and ignored-artifact preflight.
- Added bounded Supabase/Docker/Playwright commands and Windows-safe local ports
  `44321-44324`.
- Added active Supabase session checks, a migration-owned least-privileged
  `gloam_api` role, mandatory observation provenance, and bounded chain reads
  that remain deduplicated after caller timeout.
- Disabled synthetic Ana issuance by default and outside explicit
  development/test runtimes.
- Added cancellable wallet preflight and active localnet service/contract checks
  before private material or attestation binding, strict configured-origin and
  single-flight local proof controls, pre-hydration fragment scrubbing, CSP
  headers, and dynamic proof adapter loading. `/prove` First Load JS is 127 kB.
- Disabled sensitive Playwright traces/videos/automatic screenshots and added
  redaction, teardown, invalid-token, terminal-state, wallet-missing, and
  indexer-retry coverage.
- Separate allowlisted API/web process environments keep database credentials
  out of the Next.js process. Non-local deploys require the one-command
  `GLOAM_ALLOW_TESTNET_DEPLOY=true` opt-in after explicit approval.

## Exact Gate Split

- `pnpm verify`: 22 domain, 10 contract, 57 API non-Postgres, 128 web, API
  build, and Next production build.
- `pnpm supabase:test`: 68 API tests, including 11 Postgres integration cases.
- `pnpm supabase:e2e`: 21 browser cases on desktop/mobile, no real ZK proof.
- `pnpm mvp:localnet:e2e`: one separate browser product journey with a real
  localnet proof.
- `pnpm localnet:e2e`: one direct real proof plus exact replay/state checks.

## Public Network Gate

`pnpm testnet:address` passed for preprod. `pnpm testnet:balance` did not
finish wallet sync: it exited cleanly when heap use reached 1864 MB against the
1800 MB guard, before V8 OOM. No preprod deploy was attempted, and code now
requires explicit `GLOAM_ALLOW_TESTNET_DEPLOY=true` approval for any non-local
deploy. Claims such as "preprod live" or "Lace live" remain prohibited.

## Product Limit

The holder-token sandbox issuer is a local synthetic fixture, not an
authenticated payroll issuer. The mock demo and the product localnet journey
validate technical feasibility, not customer willingness to pay. An independent
proptech pilot, a real issuer channel, and a public wallet proof remain
post-MVP/publication work.
