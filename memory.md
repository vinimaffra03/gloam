# Gloam Memory

## Product Wedge

Gloam is private proof-of-income for rental and credit eligibility. The first
buyer is a B2B verifier: proptech, tenant-screening platform, rental platform,
fintech lender, or underwriting workflow that only needs to know whether
`income >= threshold`.

The broader private credential layer is the long-term vision, not the MVP
headline.

## ICP

- Buyer: B2B verifier that already collects payslips, bank statements, payroll
  reports, or income screenshots.
- First vertical: proptech / tenant screening.
- Secondary vertical: credit eligibility and fintech underwriting.
- Holder: renter or borrower.
- Issuer: employer, payroll provider, bank, accountant, or HR/payroll SaaS.

## Demo Story

Ana wants to rent a R$2,000 apartment. The rental platform requires income >=
R$6,000. Her employer/payroll issuer signs her income privately. Ana proves the
threshold, and the verifier sees only `income >= R$6,000`, never her exact
income, payslip, bank statement, or salary history.

## Claims Allowed

- Compact contract and in-circuit issuer attestation exist.
- Mock demo is green for the Ana rental story and mirrors the contract's
  observable semantics: attestation, threshold proof, replay block, below-
  threshold rejection, missing-attestation rejection and verifier read.
- Workspace gate passed on 2026-07-11 with 57 tests: domain 8, contract 6,
  API 6, web 37, plus typecheck, lint and Next build.
- Real ZK proof flow is green on Midnight localnet for the current development
  environment. On 2026-07-11, `pnpm localnet:deploy` deployed contract
  `3e1b0cf41029f5f3826d35cca0deb19c46553455cb5eba01048acc57fcb763ca`, and
  `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e` confirmed the typed
  verifier read returns a threshold at least as high as the proof threshold.
- Lace browser path is implemented; guardrail tests cover missing env,
  missing attestation and progress listeners.
- Preprod tooling exists through `@midnight-ntwrk/wallet-sdk`.

## Claims prohibited until validated

- No "production ready".
- No "testnet live" until a public preprod contract is deployed and verified.
- No "verifier never knows who the issuer was"; provider id/public key may be
  public. The honest claim is that the verifier does not see raw income,
  payslips, bank statements, or salary history.
- No "FCRA compliant", "legally sufficient proof of income", "approved for
  credit decisions", or "replaces paystubs/bank statements".
- No broad "credential layer" positioning as the first product.
- No "testnet/preprod live" until `pnpm testnet:balance` and a public deploy
  are validated.

## Harness

- Unit and build gate: `corepack pnpm@9.12.3 verify`.
- Web-focused gate: `corepack pnpm@9.12.3 --filter @gloam/web test`.
- Localnet reset/deploy gate: `pnpm localnet:reset` for a full Docker localnet
  reset or `pnpm localnet:deploy` for an already-running localnet. The scripts
  default to a `100000` NIGHT local airdrop and require at least `10` DUST before
  deploy.
- Real local proof gate: `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e` when
  Docker localnet and a deployed contract are available.
- Browser/Lace smoke gate: `node scripts/dev-lace-smoke.mjs`.
- Testnet gate: `pnpm testnet:balance` before `pnpm testnet:deploy`.

## Current Validation Notes

- 2026-07-08: demo QA passed in `demo · mock` mode on desktop and mobile.
  Positive flow and negative cases passed: replay, below threshold, missing
  attestation and verifier lookup with no proof.
- 2026-07-11: `corepack pnpm@9.12.3 verify` passed with 57 tests.
- 2026-07-08: `pnpm localnet:e2e` passed with Docker/localnet available. The
  harness produced a successful `proveIncomeAtLeast` call and state read for
  contract `f5891002a17f3523635b02cceb18c7ae49268d519c0ec470e96e21b0557b40c4`.
- 2026-07-11: `pnpm localnet:e2e` was retried after starting Docker Desktop and
  the `node`, `indexer` and `proof-server` containers. The proof path reached
  transaction submission but the node rejected it with
  `MalformedError::OutOfDustValidityWindow`. `dust status` showed dust
  available; clearing wallet cache and attempting a fresh localnet airdrop did
  not recover it.
- 2026-07-11: localnet was recovered through a controlled reset/deploy. The
  CLI hit a known Windows `sleep 3` helper issue after starting containers, but
  Docker health checks confirmed `node`, `indexer` and `proof-server` were
  healthy. Extra DUST funding was registered, `pnpm localnet:deploy` updated
  `.env.local`, and `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e` passed
  with `typedVerifierThreshold: "6957"`.
- 2026-07-11 final gate rerun: `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm
  localnet:e2e` passed again. The proof threshold was `6957` and the typed
  verifier returned `6957`, which is valid because the contract keeps the
  highest proven bound per holder.
- 2026-07-11 cleanup: the web dev server was stopped and `midnight localnet
  down` was run after validation. Run `pnpm localnet:reset` before the next
  localnet demo because the local Docker state is no longer running.
- 2026-07-11 follow-up: `localnet:reset/deploy` was patched so the localnet
  funding/DUST step is reproducible instead of relying on manual extra airdrop,
  and `dev-lace-smoke.mjs` now exits on its own after rendering `/demo`.
- 2026-07-11: `pnpm testnet:address` printed the preprod faucet address without
  wallet sync.
- 2026-07-11: `pnpm testnet:balance` with the 120s sync timeout still could not
  complete preprod wallet sync. The heap guard was lowered to 1800MB and the
  command now exits through a controlled heap-abort message instead of V8 OOM.
  Treat preprod as blocked until full wallet sync/deploy succeeds.
