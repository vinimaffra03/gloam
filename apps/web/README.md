# @gloam/web

The Gloam demo UI (Next.js App Router). Three flows - **Issuer**, **Holder**,
**Verifier** - run over a single backend seam (`CredentialBackend`).

- Screens depend only on the `CredentialBackend` interface through React
  context.
- `MockCredentialBackend` mirrors the contract's observable semantics: value
  stays private, only the threshold is disclosed, replay is blocked, and the
  highest public bound wins.
- Domain types and errors come from `@gloam/domain`; no domain logic is
  duplicated here.

Runtime mode is selected with `NEXT_PUBLIC_GLOAM_MODE`:

- `mock`: green buyer demo with no chain dependency.
- `localnet`: real ZK proof submission through the local dev-holder route and
  Docker Midnight localnet.
- `lace`: browser/Lace path implemented behind the same seam; do not claim it
  live until preprod wallet sync, deploy and read verification succeed.

```bash
pnpm --filter @gloam/web dev
pnpm --filter @gloam/web test
pnpm --filter @gloam/web build
```

The badge in the header is intentional honesty. `demo - mock` means the UI is
running mock semantics; `localnet` and `lace` must only be shown when their
matching environment and validation gates are active.
