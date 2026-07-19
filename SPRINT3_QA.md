# Sprint 3 QA: Holder And Localnet Verification

This is the original Sprint 3 evidence. The current hardening and rerun results
are tracked in [SPRINT3_1_QA.md](./SPRINT3_1_QA.md).

Validated on 2026-07-16 against a freshly reset local Supabase stack and a
freshly reset/deployed Midnight `undeployed` localnet.

## Product Result

The full product path is green:

```text
magic-link verifier -> three requests -> one-time holder link
-> anonymous /prove -> sandbox attestation -> real ZK proof
-> API-owned exact chain read -> atomic Verified -> desktop/mobile detail
```

The successful run used contract
`6a56fac5809a17dc82600dd829c15990d269b9dc63302e08e32773fb50ee5740`.
The verifier received public request metadata, `Verified`, `REDACTED`, and
`NOT COLLECTED`; it did not receive raw income, the attestation, signature,
or holder secret. The creation operator received the raw holder token once in
the private link; the verifier detail and persisted result did not retain it.

## Executed Gates

```bash
corepack pnpm@9.12.3 verify
corepack pnpm@9.12.3 supabase:test
corepack pnpm@9.12.3 supabase:e2e
GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e
GLOAM_PROOF_TIMEOUT_MS=120000 pnpm mvp:localnet:e2e
```

Focused Sprint 3 results before the final full gates:

- Domain: 22 tests passed.
- Contract: 10 tests passed; Compact V1.1 source was unchanged.
- API: 42 tests passed with Postgres, including completion races and privacy.
- Web baseline at that run: 91 tests passed; the current Sprint 3.1 suite has
  115 tests.
- Product localnet Playwright: 1 full journey passed in 1.4 minutes after the
  localnet and database setup completed.

The local desktop shell exposes Node 25.4.0, so the final `pnpm verify` gate was
also repeated successfully with an ephemeral Node 22.23.1 runtime and pnpm
9.12.3. The repository runtime and GitHub CI remain pinned to Node 22; no Node
25 behavior is part of the product contract.

## Rendered Evidence

- Desktop: `e2e/.artifacts/screenshots/mvp-localnet-verified-desktop.png`
- Mobile: `e2e/.artifacts/screenshots/mvp-localnet-verified-mobile.png`
- Mobile anonymous holder ready state:
  `e2e/.artifacts/screenshots/mvp-localnet-holder-mobile.png`

Both rendered views were checked for console errors, failed requests,
unexpected origins, horizontal overflow, inaccessible controls, and private
token text. Sensitive Playwright traces, videos, automatic screenshots, HTML
reports, and temporary failure contexts are disabled or removed by the harness.

## QA Fixes Found During The Real Journey

- Narrowed the holder-link locator to its accessible textbox.
- Made copy feedback announce `Holder link copied` through a live region.
- Required the holder proof button to finish loading before keyboard activation.
- Made the bodyless `/complete` wire contract accept no body while continuing
  to reject browser-submitted outcomes and private fields.
- Added sanitised completion diagnostics and unconditional cleanup of sensitive
  Playwright result artifacts.
- Restricted the local proof route and mode selection to development, capped
  its timeout, and removed captured CLI output from error diagnostics.
- Connected injected wallets before deriving private material and added a
  completion-only retry after a submitted proof, without retaining the holder
  secret or attestation.
- Reopening an original link with an existing claim key now resumes API-owned
  completion instead of deriving a conflicting second claim.

## Remaining Gates

- Injected wallet discovery and the wallet proof adapter are implemented and
  unit/source tested, but no public Lace proof is claimed.
- Preprod deployment, funding, wallet interaction, and public API read remain
  Sprint 4 work and require explicit approval before deploy.
- Supabase is local-only; hosted availability is not claimed.
- If proof generation fails before submission after a sandbox claim key has
  been bound, the holder must request a new private link. Retrying the existing
  link would require retaining private proof material, which this MVP refuses.
