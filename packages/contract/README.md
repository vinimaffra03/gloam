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

## Testnet (preprod) — experimental

> **Known limitation:** `pnpm testnet:deploy` drives `midnight-wallet-cli`,
> which currently runs out of memory syncing wallet state against remote
> networks (fine on localnet). An SDK-based deployer (`@midnight-ntwrk/wallet-sdk`,
> following the zkloan `preprod-remote` pattern) is in progress to replace it.
> Until then, treat this section as the intended runbook, not a working one.

1. Fund the deployer wallet with tNIGHT at https://faucet.preprod.midnight.network
   (use the wallet's `mn_addr_preprod1...` address; tokens take a few minutes).
2. Keep the local proof server running (the same Docker container as localnet).
3. From the project root:

```bash
pnpm testnet:deploy
```

The script registers DUST, deploys the credential contract to preprod and
registers provider `1` with the issuer public key, then prints the `.env.local`
lines to switch the app to testnet. The deployer's witness secret becomes the
on-chain admin — same trust model as localnet.
