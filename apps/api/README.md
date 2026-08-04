# @gloam/api

The NestJS modular monolith owns sandbox issuance, Supabase JWT validation,
organization membership, and the verification-request lifecycle. It does not
generate holder proofs or trust browser-submitted verification results.

Clean Architecture, right-sized for the MVP:

```text
src/modules/credentials/
  application/    command/query use cases and the async SignerPort
  infrastructure/ crypto/SchnorrSignerAdapter compatible with the circuit
  presentation/   HTTP controller and Zod validation at the edge
  credentials.module.ts
src/modules/auth/          Supabase getClaims adapter and bearer guard
src/modules/persistence/   Lazy Drizzle/Postgres connection
src/modules/verification/  Request use cases, ports, adapters and HTTP routes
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
| GET | `/v1/me` | Invited operator and single organization |
| POST/GET | `/v1/verification-requests` | Create or list organization requests |
| GET | `/v1/verification-requests/:id` | Organization-scoped request detail |
| POST | `/v1/verification-requests/:id/revoke` | Revoke a pending request |
| GET | `/v1/public/verification-requests/:id` | Holder-token-scoped public metadata |
| POST | `/v1/public/verification-requests/:id/sandbox-attestation` | Bind one claim key and issue Ana's synthetic attestation |

`POST /attest` accepts
`{ incomeMinor, claimKey, credentialType, validUntil, providerId? }`.
`claimKey` is 32-byte hex, `credentialType` is `MONTHLY_INCOME_BRL`, and all
bigint fields use decimal strings. Bad input maps to `400`; an unknown
`providerId` maps to `404`.

The issuer derives the holder commitment from `claimKey` and signs
`[incomeMinor, holderCommitment, credentialTypeCode, validUntil]`.

> `/attest` is a demo endpoint, disabled unless
> `GLOAM_DEV_ISSUER_ENABLED=true`. It accepts
> caller-supplied synthetic income. The MVP must use the request-token-scoped
> product sandbox issuance endpoint, where the server selects Ana's synthetic
> profile. Never present `/attest` as trusted production issuance.

## Scripts

```bash
pnpm --filter @gloam/api dev
pnpm --filter @gloam/api test
pnpm --filter @gloam/api typecheck
pnpm --filter @gloam/api build && pnpm --filter @gloam/api start
```

Key management remains demo-grade. The issuer secret is cached to
`PROVIDER_KEY_FILE` when configured. Production key management, authentication,
hosted infrastructure and production auditing are intentionally deferred.
