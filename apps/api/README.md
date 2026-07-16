# @gloam/api

The issuer service (NestJS). It signs credential attestations and exposes the
issuer public key. It does not generate proofs: the holder creates the ZK proof
client-side with the wallet and proof server.

Clean Architecture, right-sized for Sprint 1 (no database):

```text
src/modules/credentials/
  application/    command/query use cases and the async SignerPort
  infrastructure/ crypto/SchnorrSignerAdapter compatible with the circuit
  presentation/   HTTP controller and Zod validation at the edge
  credentials.module.ts
src/shared/       Zod pipe and domain-to-HTTP exception filter
```

The framework-free domain and wire contracts live in `@gloam/domain` and are
shared with the web app.

## Endpoints

The default port is `3001`.

| Method | Path | Response |
|---|---|---|
| GET | `/health` | `{ "ok": true }` |
| GET | `/issuer/public-key` | `{ providerId, pk: { x, y } }` |
| POST | `/attest` | `{ providerId, incomeMinor, claimKey, credentialType, validUntil, signature }` |

`POST /attest` accepts
`{ incomeMinor, claimKey, credentialType, validUntil, providerId? }`.
`claimKey` is 32-byte hex, `credentialType` is `MONTHLY_INCOME_BRL`, and all
bigint fields use decimal strings. Bad input maps to `400`; an unknown
`providerId` maps to `404`.

The issuer derives the holder commitment from `claimKey` and signs
`[incomeMinor, holderCommitment, credentialTypeCode, validUntil]`.

> `/attest` is a Sprint 1 demo endpoint: it is unauthenticated and accepts
> caller-supplied synthetic income. The MVP must use the request-token-scoped
> sandbox issuance endpoint planned for Sprint 2, with the server selecting the
> synthetic profile. Never present `/attest` as trusted production issuance.

## Scripts

```bash
pnpm --filter @gloam/api dev
pnpm --filter @gloam/api test
pnpm --filter @gloam/api typecheck
pnpm --filter @gloam/api build && pnpm --filter @gloam/api start
```

Key management remains demo-grade in Sprint 1. The issuer secret is cached to
`PROVIDER_KEY_FILE` when configured. Production key management, authentication,
persistence, and auditing are intentionally deferred.
