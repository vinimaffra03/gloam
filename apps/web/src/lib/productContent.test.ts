import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..', '..', '..');

describe('product docs guardrails', () => {
  it('keeps memory.md as the source of product claims', () => {
    const memory = readFileSync(join(root, 'memory.md'), 'utf8');
    expect(memory).toContain('B2B verifier');
    expect(memory).toContain('proptech');
    expect(memory).toContain('Ana');
    expect(memory).toContain('Claims prohibited');
    expect(memory).toContain('localnet:e2e');
    expect(memory).toContain('57 tests');
    expect(memory).toContain('typedVerifierThreshold: "6957"');
  });

  it('documents wallet-sdk testnet tooling and removes the old wallet-cli deploy path', () => {
    const contractReadme = readFileSync(join(root, 'packages', 'contract', 'README.md'), 'utf8');
    expect(contractReadme).toContain('@midnight-ntwrk/wallet-sdk');
    expect(contractReadme).toContain('preprod blocked');
    expect(contractReadme).not.toContain('drives `midnight-wallet-cli`');
    expect(existsSync(join(root, 'scripts', 'testnet-deploy.mjs'))).toBe(false);
  });

  it('keeps localnet and preprod status honest', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(readme).toContain('localnet%20e2e-green');
    expect(readme).toContain('pnpm localnet:reset');
    expect(readme).toContain('typed verifier threshold was `6957`');
    expect(readme).not.toContain('Real ZK proof accepted on-chain via `pnpm localnet:e2e`');
    expect(readme).not.toContain('proofs-real%20ZK%20on%20localnet');
    expect(readme).not.toContain('current 2026-07-11 run is blocked');
    expect(readme).toContain('Do not claim "testnet live"');
  });

  it('keeps tracked demo QA and privacy docs honest about Lace/preprod', () => {
    const qa = readFileSync(join(root, 'DEMO_QA.md'), 'utf8');
    const pitch = readFileSync(join(root, 'DEMO_PITCH.md'), 'utf8');
    const privacy = readFileSync(join(root, 'PRIVACY.md'), 'utf8');
    expect(qa).toContain('Preprod/Lace status');
    expect(qa).toContain('controlled heap-abort before V8 OOM');
    expect(qa).toContain('typed verifier');
    expect(pitch).toContain('DEMO_QA.md');
    expect(privacy).toContain('must not be claimed live until preprod wallet sync');
  });

  it('keeps environment examples aligned with mock, localnet and lace modes', () => {
    const env = readFileSync(join(root, '.env.example'), 'utf8');
    expect(env).toContain('NEXT_PUBLIC_GLOAM_MODE=mock');
    expect(env).toContain('NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS=');
    expect(env).toContain('GLOAM_TESTNET_INDEXER=');
    expect(env).toContain('GLOAM_TESTNET_SYNC_TIMEOUT_MS=120000');
    expect(env).toContain('GLOAM_TESTNET_HEAP_ABORT_MB=1800');
    expect(env).toContain('GLOAM_LOCALNET_AIRDROP_NIGHT=100000');
    expect(env).toContain('GLOAM_LOCALNET_MIN_DUST=10');
    expect(env).toContain('GLOAM_LACE_SMOKE_TIMEOUT_MS=60000');
  });

  it('exposes preprod address without deploy and keeps API build in verify', () => {
    const pkg = readFileSync(join(root, 'package.json'), 'utf8');
    const testnetSdk = readFileSync(join(root, 'packages', 'contract', 'scripts', 'testnet-sdk.mjs'), 'utf8');
    const localnetSdk = readFileSync(join(root, 'scripts', 'localnet-sdk.mjs'), 'utf8');
    expect(pkg).toContain('"localnet:reset"');
    expect(pkg).toContain('"localnet:deploy"');
    expect(pkg).toContain('"testnet:address"');
    expect(pkg).toContain('@gloam/api build');
    expect(localnetSdk).toContain("command === 'reset'");
    expect(localnetSdk).toContain('NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS');
    expect(localnetSdk).toContain('GLOAM_LOCALNET_AIRDROP_NIGHT');
    expect(localnetSdk).toContain('Localnet DUST is not ready');
    expect(testnetSdk.indexOf("command === 'address'")).toBeLessThan(testnetSdk.indexOf('const ctx = await initWallet(seedHex)'));
    expect(testnetSdk).toContain('GLOAM_TESTNET_SYNC_TIMEOUT_MS');
    expect(testnetSdk).toContain('GLOAM_TESTNET_HEAP_ABORT_MB');
  });

  it('keeps Lace smoke automated instead of a blocking dev launcher', () => {
    const smoke = readFileSync(join(root, 'scripts', 'dev-lace-smoke.mjs'), 'utf8');
    expect(smoke).toContain('waitForDemo');
    expect(smoke).toContain('killProcessTree');
    expect(smoke).toContain('GLOAM_LACE_SMOKE_TIMEOUT_MS');
    expect(smoke).not.toContain("child.on('exit', (code) => process.exit(code ?? 0))");
  });

  it('keeps architecture boundary rules explicit in ESLint', () => {
    const eslintConfig = readFileSync(join(root, 'eslint.config.js'), 'utf8');
    expect(eslintConfig).toContain('API application/presentation layers must use ports');
    expect(eslintConfig).toContain('Web screens must stay behind CredentialBackend');
    expect(eslintConfig).toContain('apps/web/src/app/**/page.tsx');
    expect(eslintConfig).toContain('@midnight-ntwrk/*');
    expect(eslintConfig).toContain('@/server/*');
  });

  it('keeps dev-holder API route failures friendly and capped', () => {
    const attestRoute = readFileSync(join(root, 'apps', 'web', 'src', 'app', 'api', 'dev-holder', 'attest', 'route.ts'), 'utf8');
    const verifyRoute = readFileSync(join(root, 'apps', 'web', 'src', 'app', 'api', 'dev-holder', 'verify', 'route.ts'), 'utf8');
    expect(attestRoute).toContain('Localnet attestation failed.');
    expect(verifyRoute).toContain('Localnet verifier read failed.');
    expect(attestRoute).toContain('slice(0, 1600)');
    expect(verifyRoute).toContain('slice(0, 1600)');
    expect(attestRoute).not.toContain("err instanceof Error ? err.message : 'attest failed'");
    expect(verifyRoute).not.toContain("err instanceof Error ? err.message : 'verify failed'");
  });
});
