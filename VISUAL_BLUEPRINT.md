# Gloam Visual Product Blueprint

This document is the visual system map for Gloam. It combines product scope,
user journeys, privacy boundaries, Contract V1.1 semantics, clean architecture,
business rules, stack ownership, test strategy, and MVP delivery status.

The source of truth for claim status remains [`memory.md`](./memory.md). Detailed
engineering and privacy rationale remain in [`ARCHITECTURE.md`](./ARCHITECTURE.md)
and [`PRIVACY.md`](./PRIVACY.md).

## Status Legend

| Label | Meaning |
|---|---|
| **CURRENT** | Implemented and validated in this repository |
| **PLANNED** | Approved MVP design, not yet implemented |
| **BLOCKED** | Implementation exists or is prepared, but the external validation gate has not passed |

## 1. Product Definition

### North-Star Hypothesis

> Hypothesis to validate: a proptech verifier would pay to confirm that a
> renter's signed monthly BRL income meets a request threshold without
> collecting raw income or source documents.

The local MVP validates technical feasibility and operator workflow. It does
not yet validate customer willingness to pay or an independent pilot.

```mermaid
flowchart LR
    Buyer["Proptech verifier<br/>Initial buyer"]
    Request["Income request<br/>MONTHLY_INCOME_BRL<br/>threshold + expiry"]
    Holder["Renter / holder<br/>Controls proof action"]
    Issuer["Employer / payroll issuer<br/>Signs synthetic income"]
    Proof["Request-scoped ZK proof<br/>incomeMinor >= thresholdMinor"]
    Result["Verifier result<br/>threshold + request metadata<br/>raw income redacted"]

    Buyer -->|creates| Request
    Request -->|shares holder link| Holder
    Issuer -->|issues signed attestation| Holder
    Holder -->|generates| Proof
    Proof -->|writes public claim| Result
    Result -->|checked by| Buyer
```

### Product Scope

| In the MVP | Explicitly outside the MVP |
|---|---|
| Monthly BRL income eligibility | General credential marketplace |
| One credential type: `MONTHLY_INCOME_BRL` | Credit scoring or rental decisions |
| One predicate: `incomeMinor >= thresholdMinor` | Payroll or open-banking integration |
| Invited B2B verifier | Public multi-tenant signup and billing |
| Sandbox issuer with synthetic Ana data | Holder-entered or self-attested income |
| Mock and localnet end-to-end paths | Legal or compliance certification |
| Public threshold and request metadata | A promise of issuer anonymity |

### Actors and Responsibility Boundaries

```mermaid
flowchart TB
    subgraph VerifierZone["Verifier organization"]
        Operator["Operator<br/>creates and revokes requests"]
        Portal["Verifier portal<br/>reads server-confirmed results"]
    end

    subgraph HolderZone["Holder device"]
        ProvePage["Public prove page<br/>receives token in URL fragment"]
        Wallet["Injected Midnight wallet<br/>holder authorizes proof"]
        PrivateState["Ephemeral private state<br/>secret + attestation"]
    end

    subgraph IssuerZone["Issuer boundary"]
        SandboxIssuer["Sandbox issuer<br/>knows synthetic income"]
        Signer["Issuer signer<br/>signs four-field message"]
    end

    subgraph GloamZone["Gloam services"]
        ProductAPI["Product API<br/>request policy + chain read"]
        Database["Postgres<br/>request metadata only"]
    end

    subgraph MidnightZone["Midnight public state"]
        Contract["Contract V1.1<br/>verifies proof and replay"]
        Indexer["Indexer<br/>serves exact public claim"]
    end

    Operator --> Portal
    Portal --> ProductAPI
    ProductAPI --> Database
    ProductAPI -->|holder link| ProvePage
    SandboxIssuer --> Signer
    Signer --> PrivateState
    ProvePage --> Wallet
    PrivateState --> Wallet
    Wallet --> Contract
    Contract --> Indexer
    Indexer --> ProductAPI
```

## 2. Product Surfaces

```mermaid
flowchart LR
    subgraph Current["CURRENT"]
        Landing["/<br/>Product landing"]
        Demo["/demo<br/>Issuer -> Holder -> Verifier story"]
        DevRoutes["/api/dev-holder/*<br/>Local development harness"]
        Login["/login<br/>Invited verifier magic link"]
        Dashboard["/verifier<br/>Request dashboard"]
        NewRequest["/verifier/new<br/>Create threshold request"]
        Detail["/verifier/:id<br/>Status and revocation"]
        Prove["/prove/:requestId#token=...<br/>Public holder flow"]
        Landing --> Demo
        Demo --> DevRoutes
        Login --> Dashboard --> NewRequest --> Detail
        Detail -. "one-time link handoff" .-> Prove
    end

    Demo -. "demonstrates the buyer story" .-> Dashboard
```

The existing `CredentialBackend`, mock/localnet/Lace adapters, browser storage,
and `dev-holder` routes belong to `/demo` only. Product routes use smaller
clients and server-owned verification decisions.

## 3. Target MVP Journey

### End-to-End Flow

```mermaid
flowchart TD
    Start(["Invited verifier opens magic link"])
    Auth{"Valid organization membership?"}
    Create["Create request<br/>thresholdMinor + validUntil"]
    Scope["Generate random 32-byte requestScope<br/>and raw holder token"]
    Persist["Store request metadata<br/>and SHA-256 token hash"]
    Share["Share /prove/:id#token=..."]
    HolderOpen["Holder opens link without account"]
    Token{"Token hash matches<br/>and request pending?"}
    Attest["Sandbox issuer returns<br/>synthetic signed attestation"]
    Prove["Wallet creates and submits<br/>request-scoped proof"]
    Read["API reads exact claim<br/>from Midnight/indexer"]
    Match{"All expected public<br/>metadata matches exactly?"}
    Verified["Mark request VERIFIED<br/>show REDACTED / NOT COLLECTED"]
    Pending["Remain PENDING<br/>do not expose failure reason"]
    Deny["Reject access"]

    Start --> Auth
    Auth -->|yes| Create
    Auth -->|no| Deny
    Create --> Scope --> Persist --> Share --> HolderOpen --> Token
    Token -->|yes| Attest --> Prove --> Read --> Match
    Token -->|no| Deny
    Match -->|yes| Verified
    Match -->|not yet / predicate failed| Pending
```

### Request-to-Verification Sequence

```mermaid
sequenceDiagram
    autonumber
    actor V as Verifier operator
    participant W as Next.js product UI
    participant A as NestJS product API
    participant D as Postgres
    actor H as Holder
    participant I as Sandbox issuer
    participant L as Midnight wallet
    participant C as Contract V1.1
    participant X as Indexer

    V->>W: Create monthly income request
    W->>A: POST /v1/verification-requests
    A->>D: Store expected metadata + token hash
    A-->>W: Request and fragment link
    V-->>H: Share holder link
    H->>W: Open /prove/:requestId#token=...
    W->>A: Read public request with raw token header
    A->>D: Compare SHA-256 token hash
    A-->>W: Pending request metadata
    W->>I: Request synthetic Ana attestation
    I-->>W: Private AttestationEnvelope
    H->>L: Approve proof submission
    L->>C: proveIncomeAtLeast(requestScope, thresholdMinor)
    C-->>X: Publish request-scoped claim
    W->>A: POST /complete (idempotent)
    A->>X: Read claimKey public state
    A->>D: Compare exact expected metadata
    A->>D: Persist verified result and audit event
    A-->>W: VERIFIED or still PENDING
    W-->>H: Completion state
    W-->>V: Server-confirmed result
```

## 4. Request-Scoped Contract V1.1

### Cryptographic Construction

```mermaid
flowchart TB
    RequestScope["requestScope<br/>random Bytes32"]
    HolderSecret["holderSecret<br/>private"]
    ClaimKey["claimKey = H(holderSecret, requestScope)<br/>public request key"]
    Commitment["claimCommitment(claimKey)"]
    Income["incomeMinor<br/>private Uint64 centavos"]
    Type["credentialType = 1<br/>MONTHLY_INCOME_BRL"]
    Validity["validUntil<br/>exclusive Unix seconds"]
    Signature["issuer signature over<br/>[incomeMinor, claimCommitment,<br/>credentialType, validUntil]"]
    Threshold["thresholdMinor<br/>public Uint64 centavos"]
    Circuit["proveIncomeAtLeast<br/>Contract V1.1"]
    PublicClaim["PublicIncomeClaim<br/>claimKey + thresholdMinor +<br/>credentialType + validUntil + providerId"]

    RequestScope --> ClaimKey
    HolderSecret --> ClaimKey
    ClaimKey --> Commitment
    Commitment --> Signature
    Income --> Signature
    Type --> Signature
    Validity --> Signature

    RequestScope --> Circuit
    HolderSecret --> Circuit
    Income --> Circuit
    Type --> Circuit
    Validity --> Circuit
    Signature --> Circuit
    Threshold --> Circuit
    Circuit --> PublicClaim
```

### Circuit Decision Flow

```mermaid
flowchart TD
    Input(["Private witness + public threshold"])
    Provider{"providerId registered?"}
    Signature{"signature valid for exact<br/>four-field message?"}
    Type{"credentialType ==<br/>MONTHLY_INCOME_BRL?"}
    Validity{"validUntil > 0?"}
    Predicate{"incomeMinor >= thresholdMinor?"}
    Replay{"claimKey unused?"}
    Write["Write PublicIncomeClaim<br/>and consume request nullifier"]
    Reject(["Reject transaction"])

    Input --> Provider
    Provider -->|yes| Signature
    Provider -->|no| Reject
    Signature -->|yes| Type
    Signature -->|no| Reject
    Type -->|yes| Validity
    Type -->|no| Reject
    Validity -->|yes| Predicate
    Validity -->|no| Reject
    Predicate -->|yes| Replay
    Predicate -->|no| Reject
    Replay -->|yes| Write
    Replay -->|no| Reject
```

The circuit does not own wall-clock expiry, off-chain revocation, request
membership, organization policy, or final API acceptance. Those checks belong
to the product API.

## 5. Public vs. Private Data

```mermaid
flowchart LR
    subgraph Private["PRIVATE: holder / issuer boundary"]
        RawIncome["incomeMinor"]
        Secret["holderSecret"]
        Attestation["issuer signature"]
        Documents["payslip / bank statement / payroll file"]
        RawToken["raw holder token<br/>URL fragment + request header"]
    end

    subgraph ProductDB["PRODUCT DATABASE: metadata only (CURRENT)"]
        RequestId["request ID"]
        OrgId["organization ID"]
        Expected["thresholdMinor + type + validity + providerId"]
        TokenHash["SHA-256 holder token hash"]
        Status["pending / verified / expired / revoked"]
        Audit["minimal audit events"]
    end

    subgraph PublicLedger["PUBLIC MIDNIGHT STATE"]
        Key["claimKey"]
        PublicThreshold["thresholdMinor"]
        PublicType["credentialType"]
        PublicValidity["validUntil"]
        ProviderId["providerId"]
        TxMetadata["transaction and registry metadata"]
    end

    RawIncome -->|ZK predicate only| PublicThreshold
    Secret -->|scope derivation| Key
    Attestation -->|verified, not stored| PublicLedger
    RawToken -->|hash only| TokenHash
    Expected -->|exact comparison| PublicLedger
```

### Data Handling Matrix

| Data | Issuer | Holder device | Product DB | Ledger/indexer | Verifier response |
|---|---:|---:|---:|---:|---:|
| Raw monthly income | Required at issuance | Ephemeral private state | Never | Never | Never |
| Source documents | Optional issuer-side evidence | Never required by Gloam | Never | Never | `NOT COLLECTED` |
| Holder secret | Never | Ephemeral only | Never | Never | Never |
| Issuer signature | Creates it | Ephemeral only | Never | Verified, not published as claim data | Never |
| Raw holder token | Never | URL fragment and auth header | Never | Never | One-time authenticated creation response only |
| Token hash | Never | Never | Yes | Never | Never |
| Threshold | Signs request context indirectly | Sees request | Yes | Yes | Yes |
| Credential type | Signs it | Sees request | Yes | Yes | Yes |
| Validity | Signs it | Sees request | Yes | Yes | Yes |
| Provider ID | Owns it | Sees attestation | Yes | Yes | Yes |
| Claim key | Bound by signature commitment | Derives it | Expected/result reference | Yes | Yes |

## 6. Business Rules

### Server Acceptance Decision

```mermaid
flowchart TD
    Complete["POST /complete"]
    Load{"Request exists and token valid?"}
    State{"Request is PENDING?"}
    Time{"server now < validUntil?"}
    Read{"Indexer has exact claimKey?"}
    Exact{"threshold, type, validity,<br/>provider, claim key all equal?"}
    Revoked{"request/provider/attestation revoked?"}
    Accept["Persist VERIFIED<br/>idempotently"]
    Wait["Return PENDING<br/>safe to retry"]
    Reject["Reject authorization or policy"]

    Complete --> Load
    Load -->|yes| State
    Load -->|no| Reject
    State -->|yes| Time
    State -->|already verified| Accept
    State -->|expired or revoked| Reject
    Time -->|yes| Read
    Time -->|no| Reject
    Read -->|not indexed yet| Wait
    Read -->|found| Exact
    Exact -->|yes| Revoked
    Exact -->|no| Reject
    Revoked -->|no| Accept
    Revoked -->|yes| Reject
```

### Rule Catalog

| Rule | Invariant | Owner | Required test boundary |
|---|---|---|---|
| BR-01 | Money is decimal-string centavos outside the contract | Domain | Value object and DTO schema |
| BR-02 | `requestScope` is a fresh random 32-byte value | Product API | Request creation unit/integration test |
| BR-03 | Two requests for one holder derive different claim keys | Contract/domain | Compiled simulator test |
| BR-04 | Issuer signs income, claim commitment, type, and validity in exact order | Contract + issuer API | Signer parity test |
| BR-05 | Holder cannot enter or self-attest income in the product flow | Product web/API | Browser and API test |
| BR-06 | Below-threshold proof does not become verified or reveal why to verifier | Contract + API | Circuit and request-state test |
| BR-07 | Same claim request cannot be replayed | Contract | Compiled simulator and localnet E2E |
| BR-08 | A higher but different public threshold cannot satisfy another request | Product API | Exact metadata comparison test |
| BR-09 | `now >= validUntil` fails closed | Product API | Clock-controlled unit test |
| BR-10 | Revoked or expired requests never become verified | Product API | Lifecycle integration test |
| BR-11 | Product API reads Midnight itself; browser assertions are untrusted | Product API | Tampered complete-payload test |
| BR-12 | Raw income, signatures, documents, secrets, and raw tokens never enter DB/logs | All layers | Persistence/log redaction tests |
| BR-13 | Cross-organization request access is rejected | Auth/application | Organization isolation test |
| BR-14 | Completion is idempotent while indexer visibility is pending | Application | Retry integration test |

## 7. Verification Request State Machine

```mermaid
stateDiagram-v2
    [*] --> pending: request created
    pending --> verified: exact public claim accepted
    pending --> expired: server now >= validUntil
    pending --> revoked: verifier revokes request
    verified --> verified: idempotent complete/read
    expired --> expired
    revoked --> revoked

    note right of pending
      Below threshold stays pending.
      Indexer lag stays pending.
      Verifier receives no raw-income reason.
    end note
```

Only `pending`, `verified`, `expired`, and `revoked` are durable states. Errors
are operation outcomes, not additional business states.

## 8. Clean Architecture and Dependency Rules

### Layer Map

```mermaid
flowchart TB
    subgraph Presentation["Presentation"]
        WebUI["Next.js routes and screens"]
        Http["NestJS controllers + DTO mapping"]
    end

    subgraph Application["Application"]
        UseCases["Use cases<br/>create, list, revoke, complete"]
        Ports["Ports<br/>repositories, signer, chain read, clock, token hash"]
    end

    subgraph Domain["Domain"]
        VOs["Value objects<br/>IncomeMinor, RequestScope, ClaimKey, ValidUntil"]
        Rules["Entities, status, invariants, strict schemas"]
    end

    subgraph Infrastructure["Infrastructure adapters"]
        Pg["Postgres repositories"]
        SupabaseAuth["Supabase JWT validation"]
        ChainRead["GloamReadClient adapter"]
        Schnorr["Schnorr signer adapter"]
    end

    subgraph Protocol["Independent protocol package"]
        Compact["Compact Contract V1.1"]
        Generated["Generated bindings + witnesses"]
        ReadClient["Typed read client"]
    end

    WebUI --> Http
    Http --> UseCases
    UseCases --> VOs
    UseCases --> Rules
    UseCases --> Ports
    Pg --> Ports
    SupabaseAuth --> Ports
    ChainRead --> Ports
    Schnorr --> Ports
    ChainRead --> ReadClient
    ReadClient --> Generated
    Generated --> Compact
```

Arrows point toward code that may be depended on. Infrastructure implements
application ports; application and domain never depend on infrastructure.

### Monorepo Ownership

```mermaid
flowchart LR
    DomainPkg["packages/domain<br/>CURRENT<br/>pure TypeScript"]
    ContractPkg["packages/contract<br/>CURRENT<br/>Compact + generated client"]
    ApiApp["apps/api<br/>CURRENT issuer + request lifecycle"]
    WebApp["apps/web<br/>CURRENT landing/demo/portal/prove"]
    Scripts["scripts<br/>CURRENT localnet/preprod harness"]

    ContractPkg --> DomainPkg
    ApiApp --> DomainPkg
    ApiApp --> ContractPkg
    WebApp --> DomainPkg
    WebApp -. "demo adapters only" .-> ContractPkg
    Scripts --> ContractPkg
```

### Enforced Boundaries

| Owner | Allowed | Forbidden |
|---|---|---|
| `packages/domain` | TypeScript, Zod schemas, pure rules | Next, React, Nest, Midnight runtime, app imports |
| `packages/contract` | Compact, generated bindings, typed reads | API or web imports |
| API presentation | DTO mapping and use-case calls | Midnight proving/runtime imports |
| API application | Domain and declared ports | Direct HTTP, Postgres, wallet, or proving dependencies |
| Web product screens | Product clients and view state | `devHolder` internals or direct server harness imports |
| `/demo` adapters | Mock, localnet, Lace demonstration paths | Reuse as product auth, storage, or custody model |
| Generated contract code | Compiler output only | Manual edits |

## 9. Stack Map

| Concern | Technology | Ownership | Status |
|---|---|---|---|
| Monorepo | pnpm `9.12.3` workspaces | Root | **CURRENT** |
| Runtime | Node 22 in CI | Root | **CURRENT** |
| Web | Next.js App Router `15.5.20`, React `19.2.7` | `apps/web` | **CURRENT** |
| API | NestJS 11 modular monolith | `apps/api` | **CURRENT** |
| Domain | TypeScript 5.9 + Zod strict schemas | `packages/domain` | **CURRENT** |
| ZK contract | Compact / Midnight | `packages/contract` | **CURRENT** |
| Wallet path | Injected Midnight provider discovery through `window.midnight` | Product holder flow | **CURRENT** adapter, public validation blocked |
| Auth | Supabase Auth, email magic link, public signup disabled | API/web | **CURRENT**, local pilot |
| Persistence | Supabase Postgres, server-only private schema access | API infrastructure | **CURRENT**, local pilot |
| Chain read | `GloamReadClient` behind `PublicClaimReader` | API infrastructure | **CURRENT**, localnet verified |
| Unit/integration tests | Vitest | Every owner | **CURRENT** |
| Static boundaries | ESLint restrictions | Root | **CURRENT** |
| Browser QA | Playwright verifier + anonymous holder journey | Web | **CURRENT** through Sprint 3 |
| Local chain | Midnight localnet in Docker | Harness | **CURRENT**, green 2026-07-16 |
| Public network | Midnight preprod + Lace | Release gate | **BLOCKED** |

## 10. API Ownership Map

```mermaid
flowchart LR
    subgraph CurrentAPI["CURRENT Sprint 1 issuer API"]
        Attest["POST /attest<br/>demo-only open issuance"]
        IssuerKey["GET /issuer/public-key"]
    end

    subgraph ProductAPI["CURRENT product API"]
        Me["GET /v1/me"]
        CreateReq["POST /v1/verification-requests"]
        ListReq["GET /v1/verification-requests"]
        ReadReq["GET /v1/verification-requests/:id"]
        RevokeReq["POST /v1/verification-requests/:id/revoke"]
        PublicReq["GET /v1/public/verification-requests/:id"]
        SandboxAtt["POST .../:id/sandbox-attestation"]
        CompleteReq["POST .../:id/complete<br/>API-owned chain read"]
    end

    Authenticated["Authenticated verifier"] --> Me
    Authenticated --> CreateReq
    Authenticated --> ListReq
    Authenticated --> ReadReq
    Authenticated --> RevokeReq
    HolderToken["Holder token authorization"] --> PublicReq
    HolderToken --> SandboxAtt
    HolderToken --> CompleteReq
```

The raw holder token is returned once in the authenticated creation response as
the fragment of `holderUrl`, then transported from that fragment into a holder
authorization header. It never appears in server URLs, database rows, logs, or
subsequent list/detail/result responses.

## 11. Persistence Model

The following schema is **CURRENT** through Sprint 3.1. It is intentionally narrow and
stores no raw income, source documents, attestation, signature, holder secret,
or raw holder token.

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
    ORGANIZATIONS ||--o{ VERIFICATION_REQUESTS : owns
    VERIFICATION_REQUESTS ||--o| VERIFICATION_RESULTS : produces
    VERIFICATION_REQUESTS ||--o{ VERIFICATION_EVENTS : records

    ORGANIZATIONS {
        uuid id PK
        text name
        timestamptz created_at
    }

    ORGANIZATION_MEMBERS {
        uuid organization_id FK
        uuid user_id
        text role
        timestamptz created_at
    }

    VERIFICATION_REQUESTS {
        uuid id PK
        uuid organization_id FK
        uuid created_by FK
        smallint credential_type
        numeric threshold_minor
        bytea request_scope
        bytea token_hash
        bytea claim_key
        numeric provider_id
        numeric valid_until
        text status
        timestamptz created_at
    }

    VERIFICATION_RESULTS {
        uuid request_id PK
        bytea claim_key
        numeric threshold_minor
        smallint credential_type
        numeric provider_id
        numeric valid_until
        text observed_network
        text observed_contract_address
        timestamptz observed_at
        timestamptz verified_at
    }

    VERIFICATION_EVENTS {
        uuid id PK
        uuid request_id FK
        text event_type
        uuid actor_user_id
        timestamptz created_at
    }
```

## 12. Runtime Modes

```mermaid
flowchart TB
    UI["Same /demo story"]

    subgraph Mock["MOCK: CURRENT and green"]
        MockBackend["In-memory MockCredentialBackend"]
        MockSemantics["Mirrors observable request semantics"]
        MockBackend --> MockSemantics
    end

    subgraph Localnet["LOCALNET: CURRENT and green"]
        DevHolder["Dev-holder route / process"]
        LocalWallet["Local wallet + DUST"]
        LocalContract["Contract V1.1 undeployed stack"]
        LocalIndexer["Local indexer + proof server"]
        DevHolder --> LocalWallet --> LocalContract --> LocalIndexer
    end

    subgraph Preprod["PREPROD / LACE LIVE: BLOCKED"]
        Lace["Injected Lace wallet path implemented"]
        PublicContract["Public Contract V1.1 deploy not verified"]
        PublicRead["Public proof/read gate not verified"]
        Lace -.-> PublicContract -.-> PublicRead
    end

    UI --> MockBackend
    UI --> DevHolder
    UI --> Lace
```

| Mode | What it proves | What it does not prove |
|---|---|---|
| Mock | Buyer UX, request isolation semantics, friendly errors | Real cryptography or public chain behavior |
| Localnet | Real Contract V1.1 proof, replay, exact typed read | Public network availability or Lace usability |
| Preprod/Lace | Required public release evidence | Currently blocked; no live claim allowed |

## 13. TDD and Quality Harness

### Change Workflow

```mermaid
flowchart LR
    Rule["1. Name owning rule"]
    Red["2. Add failing test<br/>RED"]
    Implement["3. Minimal implementation"]
    Green["4. Focused test<br/>GREEN"]
    Refactor["5. Refactor inside boundaries"]
    Verify["6. pnpm verify"]
    Localnet["7. Compile + localnet E2E<br/>when contract changes"]
    Browser["8. Desktop/mobile user QA<br/>when behavior is visible"]
    Evidence["9. Update memory/docs<br/>with measured status"]

    Rule --> Red --> Implement --> Green --> Refactor --> Verify
    Verify --> Localnet --> Browser --> Evidence
```

### Test Ownership Pyramid

```mermaid
flowchart TB
    Browser["Few: rendered buyer journeys<br/>desktop + mobile + accessibility"]
    E2E["Real gates: localnet proof + typed read<br/>API request lifecycle integration"]
    Adapter["Adapter tests: signer, repositories,<br/>chain read, auth, friendly failures"]
    Unit["Many: domain values, DTO boundaries,<br/>use cases, Contract simulator rules"]

    Unit --> Adapter --> E2E --> Browser
```

### Required Gates

| Change type | Mandatory gates |
|---|---|
| Domain or DTO | Owning red/green tests, typecheck, `pnpm verify` |
| Compact contract | Simulator red/green, compile, generated diff review, clean localnet deploy/E2E |
| API behavior | Use-case tests, controller tests, isolation/persistence integration, `pnpm verify` |
| Product UI | Source/unit tests, browser happy/adverse paths, desktop/mobile overflow and console check |
| Claim or status docs | Product guardrail test and evidence from the named gate |

## 14. MVP Delivery Map

```mermaid
flowchart LR
    S1["Sprint 1<br/>Contract + domain<br/>CURRENT / COMPLETE"]
    S2["Sprint 2<br/>API + Postgres + verifier portal<br/>CURRENT / COMPLETE"]
    S3["Sprint 3<br/>Holder link + wallet adapter + full localnet<br/>CURRENT / COMPLETE"]
    S4["Sprint 4<br/>Preprod publication gate<br/>BLOCKED by external validation"]
    Post["Post-MVP<br/>Embedded wallet spike,<br/>real issuer, billing, enterprise hardening"]

    S1 --> S2 --> S3 --> S4 --> Post
```

### Delivery Breakdown

| Capability | Current state | Exit evidence |
|---|---|---|
| Contract V1.1 and domain | **CURRENT**, complete | Compiled tests + localnet exact read |
| Issuer signing service | **CURRENT**, demo boundary | Four-field signing parity tests |
| Landing, `/demo`, verifier portal, and `/prove` | **CURRENT**, green | 115 web tests + rendered QA |
| Organization/auth/request persistence | **CURRENT**, Sprint 2 | Local Supabase migrations + isolation tests |
| Verifier portal | **CURRENT**, Sprint 2 | Invited operator creates/revokes/reads requests |
| Holder link and product proof client | **CURRENT**, Sprint 3 | Fragment token + real localnet flow E2E |
| API-owned chain verification | **CURRENT**, Sprint 3 | Exact read + atomic `Verified`; browser payload rejected |
| Preprod / Lace live | **BLOCKED**, Sprint 4 gate | Public deploy + wallet proof + API read |
| Embedded wallet | Post-MVP spike | Three-day feasibility report |

## 15. MVP Definition of Done

```mermaid
flowchart TD
    Product["One invited proptech operator<br/>creates three synthetic requests"]
    Holder["Holder opens a one-time link<br/>without an account"]
    Privacy["No raw income, documents, signature, or secret;<br/>raw token only in one-time creation response"]
    Proof["Mock demo green;<br/>product localnet journey green"]
    Server["API independently reads and accepts<br/>exact Midnight public claim"]
    Security["Expiry, revocation, replay, token,<br/>and organization isolation pass"]
    UX["Desktop/mobile basic semantic,<br/>keyboard and overflow checks pass"]
    Done(["Technical MVP mock/localnet complete;<br/>market validation pending"])

    Product --> Holder --> Privacy --> Proof --> Server --> Security --> UX --> Done
```

Preprod is a publication gate, not a reason to falsify the mock/localnet MVP
status. A public claim becomes valid only after public deploy, Lace proof, and
server read all pass.

## 16. One-Screen Operating Model

```mermaid
flowchart LR
    Why["WHY<br/>Reduce document collection<br/>for rental eligibility"]
    Who["WHO<br/>Invited proptech verifier<br/>and renter holder"]
    What["WHAT<br/>Request-scoped proof of<br/>monthly BRL income threshold"]
    How["HOW<br/>Issuer signature + Compact ZK<br/>+ API-owned exact chain read"]
    Guard["GUARDRAILS<br/>Data minimization, exact metadata,<br/>expiry, revocation, replay, isolation"]
    Measure["SUCCESS<br/>Three requests created; one real proof verified<br/>without technical intervention"]

    Why --> Who --> What --> How --> Guard --> Measure
```

## 17. Naming Glossary

| Term | Precise meaning |
|---|---|
| `incomeMinor` | Signed monthly income in integer BRL centavos; private |
| `thresholdMinor` | Requested and publicly proven threshold in integer BRL centavos |
| `requestScope` | Fresh random 32-byte value unique to one request |
| `holderSecret` | Holder-private secret used with request scope; never persisted by product API |
| `claimKey` | Request-specific public ledger key derived from holder secret and scope |
| `claimCommitment` | Hash commitment signed by issuer instead of exposing holder secret |
| `AttestationEnvelope` | Private signed income payload used by the holder proof client |
| `PublicIncomeClaim` | Exact public claim metadata read by the verifier API |
| `providerId` | Public issuer registry identifier; not an anonymity mechanism |
| `complete` | Idempotent API operation that reads chain state and applies product policy |
| `verified` | Server-confirmed exact claim match, not a browser assertion |
