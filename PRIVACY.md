# Privacy Model

Gloam is a selective-disclosure credential system for Midnight. An issuer signs a
private fact about a holder, the holder proves a predicate over that fact, and a
verifier checks the public result without learning the underlying value.

The first credential is proof of income, but the primitive is deliberately more
general: `value >= threshold` over an issuer-attested private attribute.

## Threat Model

Gloam protects the holder's underlying attribute value from verifiers, public
ledger observers, and the issuer service after issuance. The verifier should
learn only the disclosed predicate, such as "income is at least 5000".

The issuer is trusted for the truth of the attested fact in the MVP. A dishonest
issuer can sign a false value; Midnight proves that a signed private value
satisfied the predicate, not that the real-world payroll source was honest.
Multi-issuer attestations and policy thresholds are future hardening paths.

The holder controls the private state and generates proofs client-side. The API
must never receive the private value for proof generation.

## Public Data

The following data may be public:

- Issuer/provider public key or provider identifier.
- The holder-derived public reference used for the proven claim.
- The disclosed threshold or predicate result.
- Nullifiers and replay-protection markers.
- Contract addresses, transaction metadata, and other chain-visible state.

## Private Data

The following data must stay private:

- The raw credential value, such as exact income.
- Issuer signature material before it is consumed by the circuit.
- Holder secret material, PIN-derived witness inputs, and local private state.
- Issuer private signing key (`PROVIDER_KEY_FILE`, default `.provider-key.json`).

## Invariants

- Proof generation is client-side. The Nest API is issuer-only; it signs
  attestations and exposes public verification data, but does not prove.
- The Compact circuit verifies the issuer signature in-circuit before accepting
  a claim.
- The ledger records only the disclosed predicate surface, not the underlying
  value.
- Replays are blocked by nullifiers.
- For repeated proofs, the public bound is monotonic: the highest proven
  threshold is kept instead of lowering the claim.
- `@gloam/domain` remains framework-free and cannot import Next, Nest, React,
  Compact runtime, or app infrastructure.

## Current Demo Boundary

The web app ships three backends behind one seam (`CredentialBackend`):

- `mock` — in-memory replica of the contract semantics (no chain).
- `localnet` — REAL ZK proofs on the local Midnight network via a dev-holder
  agent that runs on the holder's own machine. Witness data is passed only to
  the local prover process; the issuer API still never sees it. This mode is
  guarded to `network=undeployed` and refuses to run against remote networks,
  because a hosted "prove for me" server would break the privacy model.
- `lace` — the production path: the proof is generated in the holder's browser
  via the Lace wallet connector and the proof server the wallet configures.
  Holder secret and attestation live in browser storage (demo-grade; a product
  would gate them behind encrypted storage/passkeys).

Remaining boundary: the full browser proof flow requires a funded wallet on a
public network (preprod deploy pending). The Lace read/proof path is
implemented, but must not be claimed live until preprod wallet sync, deploy and
browser read verification succeed.

## Key Management

`.provider-key.json` is demo-grade persistence for the issuer secret and is
gitignored. Production signing must move to authenticated issuer workflows with
managed key storage such as an HSM or equivalent custody layer.
