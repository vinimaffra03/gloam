# Gloam Demo QA

Last updated: 2026-07-15

## Scope

- Product surfaces: `/` and `/demo`.
- Browser mode: `demo - mock`.
- Rendered QA URL: `http://127.0.0.1:3113`.
- Desktop viewport: `1440x900`.
- Mobile content viewport: `375x844`.
- Contract V1.1 localnet: green after clean reset, deploy, real proof, and an
  exact typed claim read.
- Preprod/Lace status: implemented but not live. The last wallet-sync
  validation ended through the controlled heap-abort before V8 OOM, before a
  public deploy/read could be verified.

## Buyer Flow Checked

1. The sandbox issuer signs Ana's synthetic R$8,500 monthly income.
2. Ana proves `income >= R$6,000` for one request-scoped claim.
3. The verifier looks up that exact public claim key.
4. The verifier sees `Proof verified`, `REDACTED`, `NOT COLLECTED`, and the
   public validity timestamp.

The browser never displays or submits a claimed verification result for the
verifier to trust. It asks the backend for the public claim associated with the
request key.

## Rendered QA Result

- Desktop landing and `/demo`: passed visual inspection.
- Mobile `/demo`: passed; panel bounds were `20..355` in a 375 px content
  viewport.
- Mobile horizontal overflow: none (`scrollWidth=375`, `clientWidth=375`).
- Public claim-key copy button: passed, including live feedback and clipboard
  equality.
- Below-threshold income: proof not issued; no raw income disclosed.
- Missing holder attestation: proof not issued with an actionable message.
- Same request replay: proof not issued with a fresh-request instruction.
- Browser console warnings/errors: none on the checked landing and demo flows.
- Loading and outcome states were exposed through status/alert semantics.

One misleading issuer success sentence found during rendered QA was fixed under
a regression test: a credential now promises only thresholds it actually
satisfies.

## Local Evidence

Screenshots are ignored local QA artifacts, not tracked release assets:

- `reports/qa/mvp-v11-landing-desktop.png`
- `reports/qa/mvp-v11-demo-desktop-verified.png`
- `reports/qa/mvp-v11-demo-mobile-verified.png`

## Validation Gates

- `corepack pnpm@9.12.3 verify`: passed with 87 tests.
- `corepack pnpm@9.12.3 --filter @gloam/web test`: passed with 54 tests.
- `corepack pnpm@9.12.3 --filter @gloam/contract test:compile`: passed with 10
  compiled simulator tests.
- `corepack pnpm@9.12.3 localnet:reset`: passed and deployed Contract V1.1 at
  `9eb4025305b363153c80636fde7b2dd87fa1f7ccf1dc59522244e6454aca2771`,
  then registered provider `1`.
- `GLOAM_PROOF_TIMEOUT_MS=120000 corepack pnpm@9.12.3 localnet:e2e`: passed a
  real proof. The latest typed read matched claim key
  `b6fd488f5b4efbb1b63944c8a67f4d5efcd7818bea18ab85cf32c7a809e988b0`,
  threshold `765000` minor units, `MONTHLY_INCOME_BRL`, validity, and provider
  `1`.
- `node scripts/verify-claim.mjs <claimKey>`: passed for the E2E request.
- `corepack pnpm@9.12.3 testnet:address`: passed without wallet sync and printed
  `mn_addr_preprod1s9v6qk46umder9q88x2v6jc93l6qj8nazv0uq4wp8kkzfg2f0j3qlsfplw`.
- `node scripts/dev-lace-smoke.mjs`: passed in `undeployed` mode against the
  current local contract. This checks env wiring and rendering, not a Lace
  wallet proof or public preprod read.
- `GLOAM_TESTNET_SYNC_TIMEOUT_MS=120000 GLOAM_TESTNET_HEAP_ABORT_MB=1800 pnpm
  testnet:balance`: the last validation used a controlled heap-abort before V8
  OOM. It did not establish a live preprod claim.

The repository and CI pin Node 22. This local browser and repository pass ran on
Node 25.4.0, so CI remains the Node 22 parity gate.

## Remaining Risks

- `/demo` mock mode is suitable for a pitch and buyer-flow test, not a
  production verifier integration.
- Contract V1.1 localnet evidence applies only to the local `undeployed` stack.
  Re-run reset and E2E after any contract or state reset.
- The current issuer endpoint and web backends are `/demo`-only. Authenticated
  requests, Postgres persistence, and the verifier portal belong to MVP Sprint
  2 and are not complete.
- Lace browser proof/read must not be described as live until a public preprod
  contract, proof transaction, and API read are verified.
