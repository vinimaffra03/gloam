# @gloam/contract

The Gloam Compact smart contract is the core of the product. It implements a
selective-disclosure credential primitive: an issuer-attested private attribute
is proven against a threshold, revealing only the predicate.

## Files

- `src/credential.compact` - the contract, with proof of income as the first credential.
- `src/schnorr.compact` - Schnorr/Jubjub signature verification, run in-circuit.
- `src/witnesses.ts` - private state and witness implementations.
- `src/test/` - in-process simulator plus the privacy spec.
- `src/managed/credential/` - Compact compiler output.

## Privacy Invariants

- The attribute value lives in witness/private state and never reaches the ledger.
- A proof discloses only the threshold and the predicate result.
- Attestations are issuer-signed with Schnorr/Jubjub and verified in-circuit.
- Holder identity is witness-derived, not the wallet key.
- Nullifiers block replay of the same holder/threshold proof.
- The public record keeps the highest threshold proven per holder.

## Build And Test

Requires the Midnight Compact toolchain, compiler `0.31.x`, language `0.23`,
installed on Linux/WSL.

```bash
pnpm --filter @gloam/contract compact
pnpm --filter @gloam/contract test
```

The ZK proving/verifier keys under `src/managed/**/keys` and `**/zkir` are large
and regenerable. The JS/TS bindings under `src/managed/**/contract` are kept so
the repo type-checks after a clean clone.

## Localnet E2E

Deploying and generating real proofs needs the Midnight proof server and a
funded wallet. For localnet, after the contract is deployed and provider `1` is
registered, run from the project root:

```bash
pnpm localnet:e2e
```

The script requests an issuer signature, passes the attested income and
signature as private witnesses to the local CLI process, calls
`proveIncomeAtLeast`, and records only the threshold on-chain.

## Testnet

Testnet deployment is still a separate gate after the browser wallet connector
and real web backend are wired.
