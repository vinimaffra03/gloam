# Gloam

**Selective-disclosure private credentials on Midnight.**

An **issuer** attests a private fact about a **holder** (e.g. income). The holder
generates a **zero-knowledge proof of a predicate** over that fact
(`income ≥ X`, `is_employed`, `tenure ≥ N`, `accredited`) that reveals **only the
predicate** — never the underlying value. A **verifier** checks the resulting
attestation **on-chain**, without ever contacting the issuer.

> Strip privacy and there is no product: you would just be handing over the
> document. Gloam only exists because of Midnight's programmable selective
> disclosure. See [PRIVACY.md](./PRIVACY.md).

First credential: **proof of income** for rentals and loans — Midnight's own
[Request for Startups](https://midnight.network/request-for-start-ups) "ZK-Verified
Proof of Income Service". The same primitive extends to employment, age, tenure,
certifications, accredited-investor status and compliance checks.

## Monorepo layout (pnpm workspaces)

```
packages/
  contract/   Compact smart contract + generated bindings + typed client  (the core)
  domain/     Framework-free domain: value objects, entities, predicates, DTOs
apps/
  api/        NestJS issuer service (signs attestations; reads/verifies on-chain)
  web/        Next.js App Router — Issuer / Holder / Verifier flows
```

## Getting started

```bash
corepack enable            # provides pnpm
pnpm install
pnpm test                  # runs every package's test suite
pnpm lint                  # enforces package boundaries
pnpm typecheck             # TypeScript checks across the workspace
pnpm --filter @gloam/web build
```

For the full local gate, run:

```bash
pnpm verify
```

Per-package scripts: `build`, `test`, `typecheck`, `lint`. The Compact contract is
compiled with the Midnight toolchain (see [packages/contract/README.md](./packages/contract/README.md)):

```bash
pnpm --filter @gloam/contract compact
```

With Docker/localnet running and `.env.local` configured, run the real local
proof flow:

```bash
pnpm localnet:e2e
```

That script requests an issuer signature, keeps the holder witness data local,
calls `proveIncomeAtLeast` through the proof server and confirms the public
threshold was recorded on-chain.

CI lives in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) and runs lint,
typecheck, tests, package builds and the Next.js production build. Compact full
compile remains documented as a Midnight-toolchain step because the compiler is
not installed from npm.

## License

Apache-2.0. See [LICENSE](./LICENSE).

> Status: contract + issuer signer + web mock flow are green and CI-friendly.
> Localnet is running, the contract is deployed, provider `1` is registered, and
> `pnpm localnet:e2e` has submitted a real proof transaction. The remaining
> product gate is the browser Midnight backend, wallet connector and testnet
> deployment.
