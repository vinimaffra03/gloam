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

Deploying and generating real proofs needs Docker localnet, the Midnight proof
server and a funded wallet. The root scripts keep this reproducible:

```bash
pnpm localnet:reset
pnpm localnet:deploy
```

`localnet:reset` performs a controlled Docker localnet reset, then deploys the
contract and registers provider `1`. `localnet:deploy` uses an already-running
localnet and updates `.env.local` with the new contract address. Both commands
default to a `100000` NIGHT local airdrop and require at least `10` DUST before
deploy (`GLOAM_LOCALNET_AIRDROP_NIGHT` and `GLOAM_LOCALNET_MIN_DUST` can
override those values for debugging).

After deployment, run from the project root:

```bash
GLOAM_PROOF_TIMEOUT_MS=120000 pnpm localnet:e2e
```

The script requests an issuer signature, passes the attested income and
signature as private witnesses to the local CLI process, calls
`proveIncomeAtLeast`, and should record only the threshold on-chain.

Last validated workspace status: **localnet green** on 2026-07-11 for the local
`undeployed` stack. The recovered contract was
`3e1b0cf41029f5f3826d35cca0deb19c46553455cb5eba01048acc57fcb763ca`, and
`pnpm localnet:e2e` confirmed the typed verifier read returns a threshold at
least as high as the proof threshold. The final gate run proved `6957` and read
`6957`, because the public record keeps the highest proven bound. Only claim
localnet green for environments where this command completes and the typed
verifier read confirms the recorded threshold. The localnet was torn down after
validation; run `pnpm localnet:reset` to recreate and redeploy it.

## Testnet (preprod) - experimental

`pnpm testnet:address`, `pnpm testnet:balance` and `pnpm testnet:deploy` now
use `@midnight-ntwrk/wallet-sdk`, following the zkloan preprod-remote pattern.
The tooling is implemented, but the current status is **preprod blocked** until
a funded wallet can sync/deploy without timeout or heap-abort guard failures.
Do not claim "testnet live" until a public contract address is deployed and
verified.

1. Print the faucet address without network sync:

```bash
pnpm testnet:address
```

2. Fund the deployer wallet with tNIGHT at https://faucet.preprod.midnight.network
   (use the printed `mn_addr_preprod1...` address; tokens take a few minutes).
3. Keep the local proof server running (the same Docker container as localnet).
4. Check the wallet first:

```bash
pnpm testnet:balance
```

`GLOAM_TESTNET_SYNC_TIMEOUT_MS` defaults to `120000`; `GLOAM_TESTNET_HEAP_ABORT_MB`
defaults to `1800`. A timeout or heap guard exit means preprod is still blocked,
not live.

5. From the project root:

```bash
pnpm testnet:deploy
```

The script registers DUST, deploys the credential contract to preprod and
registers provider `1` with the issuer public key, then prints the `.env.local`
lines to switch the app to testnet. The deployer's witness secret becomes the
on-chain admin - same trust model as localnet.
