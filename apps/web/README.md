# @gloam/web

The existing Next.js **Issuer**, **Holder**, and **Verifier** flow is a `/demo`
harness. Its `CredentialBackend`, mock/localnet/Lace adapters, browser storage,
and `dev-holder` routes are explicitly demo-only. They are not product APIs,
wallet custody, authentication, or persistence.

The demo mirrors Contract V1.1:

- each attestation creates one random 32-byte `requestScope` and derives one
  request-specific public `claimKey`;
- verifier reads use that exact claim key, never a holder-global record;
- replay protection applies to the request claim, with no highest-threshold
  accumulator;
- UI inputs are whole BRL, while issuer API and contract calls use centavos;
- the credential is `MONTHLY_INCOME_BRL` with an explicit 15-minute demo
  `validUntil`; and
- raw income is absent from verifier-facing claims.

Runtime mode is selected with `NEXT_PUBLIC_GLOAM_MODE`:

- `mock`: in-memory demo semantics with no chain dependency.
- `localnet`: local-only ZK submission through the demo `dev-holder` routes.
- `lace`: browser/Lace demo path. Its `localStorage` state is demo-grade only.

The product holder uses the separate
`NEXT_PUBLIC_GLOAM_PRODUCT_PROOF_MODE=disabled|localnet|wallet` boundary.
Production defaults to `disabled`; `localnet` is development-only; and
`wallet` is accepted only when the public chain configuration and the tracked
Compact artifact manifest are complete. `pnpm --filter @gloam/web build:wallet`
is the strict wallet bundle gate.

```bash
pnpm --filter @gloam/web dev
pnpm --filter @gloam/web test
pnpm --filter @gloam/web typecheck
```

Product routes are separate from that demo seam:

- `/login` uses Supabase magic links for invited operators;
- `/verifier`, `/verifier/new`, and `/verifier/:id` use a server-only Nest API
  client for list/create/detail/revoke; and
- `/prove/:requestId` captures the one-time holder token, keeps private proof
  state in memory, submits through localnet or an injected wallet adapter, and
  asks the API to confirm the public claim independently.

Run the fast portal gate with `pnpm supabase:e2e` and the complete product proof
gate with `pnpm mvp:localnet:e2e`.
