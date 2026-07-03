# @gloam/api

The **issuer service** (NestJS). It signs credential attestations and exposes the
issuer public key. It is deliberately **not** where proofs are generated — on
Midnight, the ZK proof is produced client-side by the holder (wallet + proof
server), so a private value never reaches any server.

Clean Architecture, right-sized (no database; state lives on-chain):

```
src/modules/credentials/
  application/    use-cases (IssueAttestation) + ports (SignerPort) — framework-free
  infrastructure/ crypto/SchnorrSignerAdapter (verbatim-compatible with the circuit)
  presentation/   http/CredentialsController + Zod validation at the edge
  credentials.module.ts
src/shared/       pipes (Zod) + filters (domain → HTTP)
```

The rich domain (value objects, predicates, DTOs) lives in `@gloam/domain` and is
reused by both this API and the web app — no duplication.

## Endpoints (default port 3001)

| Method | Path | Response |
|---|---|---|
| GET | `/health` | `{ "ok": true }` |
| GET | `/issuer/public-key` | `{ providerId, pk: { x, y } }` (decimal strings) |
| POST | `/attest` | `{ providerId, signature: { announcement: { x, y }, response } }` |

`POST /attest` body: `{ income, holderKeyHash, providerId? }` — all bigints as
decimal strings. Bad input → `400`; unknown `providerId` → `404`.

## Scripts

```bash
pnpm --filter @gloam/api dev        # tsx watch
pnpm --filter @gloam/api test       # unit tests (signer + use case)
pnpm --filter @gloam/api typecheck
pnpm --filter @gloam/api build && pnpm --filter @gloam/api start
```

> DEMO-GRADE key management: the issuer secret is cached to `PROVIDER_KEY_FILE`
> (gitignored). Production would use an HSM + authenticated `/attest`.
