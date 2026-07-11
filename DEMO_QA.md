# Gloam Demo QA

Last updated: 2026-07-11

## Scope

- Product surface: `/` and `/demo`.
- Primary mode: `demo - mock`.
- Rendered QA URL: `http://127.0.0.1:3113/demo`.
- Desktop viewport: `1440x900`.
- Mobile viewport: `390x844`.
- Localnet status: real ZK gate green on the local `undeployed` stack after
  reset/deploy.
- Preprod/Lace status: implemented path, not live. Preprod wallet sync is
  blocked by controlled heap guard before deploy/read validation.

## Buyer Flow Checked

1. Issuer signs Ana's income attestation for R$8,500.
2. Holder proves `income >= R$6,000`.
3. Verifier checks the published threshold.
4. Verifier sees `Proof verified`, `REDACTED`, and `NOT COLLECTED`.

## Rendered QA Result

- Desktop `/demo`: passed.
- Copy button for public holder key: visible.
- Mobile `/demo`: passed.
- Mobile horizontal overflow: none (`scrollWidth=375`, `clientWidth=375`).
- Console errors: none.
- Failed requests: none.

## Evidence

Screenshots are local QA artifacts and intentionally not committed:

- `reports/qa/final-demo-desktop.png`
- `reports/qa/final-demo-verified.png`
- `reports/qa/final-demo-mobile.png`

## Commands

- `corepack pnpm@9.12.3 verify`: passed with 56 tests.
- `corepack pnpm@9.12.3 --filter @gloam/web test`: passed with 36 tests.
- `corepack pnpm@9.12.3 --filter @gloam/web typecheck`: passed.
- `pnpm localnet:deploy`: passed; deployed
  `d551dfa56a70c13ba2608de03819130b07c43ce224430509d65f01ac11d44f5c` and
  updated `.env.local`.
- `GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e`: passed; final proof
  threshold was `5628` and typed verifier read returned `8305` because the
  contract keeps the highest proven bound.
- `pnpm testnet:address`: passed; printed preprod faucet address without wallet
  sync.
- `GLOAM_TESTNET_SYNC_TIMEOUT_MS=120000 GLOAM_TESTNET_HEAP_ABORT_MB=1800 pnpm
  testnet:balance`: controlled heap-abort before V8 OOM; preprod remains
  blocked.
- `node scripts/dev-lace-smoke.mjs`: passed as implementation smoke on
  `http://127.0.0.1:3114/demo`; issuer API attested locally and holder proof
  attempt showed the friendly missing-wallet error.
- Cleanup: web dev server was stopped and `midnight localnet down` was run
  after validation. Re-run `pnpm localnet:reset` before another localnet demo.

## Remaining Risks

- Mock demo is usable for pitch/video today, but it is not a production verifier
  integration and must be labeled as mock.
- Localnet is green only for this local `undeployed` environment and current
  validated contract. Re-run `pnpm localnet:reset` and `pnpm localnet:e2e`
  after any reset, teardown or redeploy.
- Lace browser proof/read path must not be described as live until a public
  preprod contract is deployed and verified.
