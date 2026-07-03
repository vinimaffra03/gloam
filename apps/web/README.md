# @gloam/web

The Gloam demo UI (Next.js App Router). Three flows — **Issuer**, **Holder**,
**Verifier** — over a single backend seam (`CredentialBackend`).

- Screens depend only on the `CredentialBackend` interface (via React context).
- `MockCredentialBackend` faithfully mirrors the contract's observable semantics
  (value stays private, only the threshold is disclosed, anti-replay, max-bound).
- Domain types + errors come from `@gloam/domain` — no logic duplicated here.

At Fase 3 (Docker/testnet), a real `MidnightCredentialBackend` — which generates
the ZK proof **client-side** via the wallet + proof server — is dropped in by
changing the `backend` passed to `CredentialBackendProvider`. No screen changes.

```bash
pnpm --filter @gloam/web dev        # http://localhost:3000
pnpm --filter @gloam/web test       # mock-semantics spec
pnpm --filter @gloam/web build
```

The badge in the header ("demo · mock") is intentional honesty: it is not hitting
the chain yet.
