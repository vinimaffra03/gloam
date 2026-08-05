import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..', '..', '..');

describe('product docs guardrails', () => {
  it('keeps the verifier result explicit about redacted and uncollected data', () => {
    const verifier = readFileSync(
      join(root, 'apps', 'web', 'src', 'features', 'verifier', 'VerifierScreen.tsx'),
      'utf8',
    );
    expect(verifier).toContain('Proof verified');
    expect(verifier).toContain('REDACTED');
    expect(verifier).toContain('NOT COLLECTED');
  });

  it('keeps memory.md as the source of product claims', () => {
    const memory = readFileSync(join(root, 'memory.md'), 'utf8');
    expect(memory).toContain('source of truth for product claims');
    expect(memory).toContain('proptech');
    expect(memory).toContain('MONTHLY_INCOME_BRL');
    expect(memory).toContain('fresh random 32-byte `requestScope`');
    expect(memory).toContain('There is no holder-global claim and no highest-threshold accumulator.');
    expect(memory).toContain('Contract V1.1 localnet');
    expect(memory).toContain('pnpm localnet:e2e');
    expect(memory).toContain('pnpm mvp:localnet:e2e');
    expect(memory).toContain('API independently read and');
    expect(memory).toContain('exact public metadata');
    expect(memory).toContain('exist for `/demo` only');
  });

  it('documents the supported Contract V1.1 compile and validation path', () => {
    const contractReadme = readFileSync(join(root, 'packages', 'contract', 'README.md'), 'utf8');
    expect(contractReadme).toContain('Contract V1.1');
    expect(contractReadme).toContain('pnpm --filter @gloam/contract test:compile');
    expect(contractReadme).toContain('scripts/compile-compact.mjs');
    expect(contractReadme).toContain('Preprod deployment: blocked/unverified.');
    expect(existsSync(join(root, 'scripts', 'testnet-deploy.mjs'))).toBe(false);
  });

  it('keeps localnet and preprod status honest', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(readme).toContain('| Contract V1.1 localnet |');
    expect(readme).toContain('Preprod and Lace live flow | Blocked and unverified');
    expect(readme).toContain('There is no global holder record and no "highest threshold"');
    expect(readme).not.toContain('localnet%20e2e-green');
  });

  it('keeps tracked demo QA and privacy docs honest about Lace/preprod', () => {
    const qa = readFileSync(join(root, 'DEMO_QA.md'), 'utf8');
    const pitch = readFileSync(join(root, 'DEMO_PITCH.md'), 'utf8');
    const privacy = readFileSync(join(root, 'PRIVACY.md'), 'utf8');
    expect(qa).toContain('Preprod/Lace status');
    expect(qa).toContain('controlled heap-abort before V8 OOM');
    expect(qa).toContain('must not be described as live');
    expect(qa).toContain('2026-07-15');
    expect(qa).toContain('87 tests');
    expect(qa).toContain('54 tests');
    expect(qa).toContain('9eb4025305b363153c80636fde7b2dd87fa1f7ccf1dc59522244e6454aca2771');
    expect(qa).not.toContain('public holder key');
    expect(qa).not.toContain('highest proven bound');
    expect(pitch).toContain('DEMO_QA.md');
    expect(pitch).toContain('proptech');
    expect(pitch).toContain('2026-07-15');
    expect(pitch).not.toContain('rental and credit');
    expect(privacy).toContain('remain blocked/unverified');
    expect(privacy).toContain('are `/demo`-only');
  });

  it('keeps page metadata focused on the initial rental buyer', () => {
    const layout = readFileSync(join(root, 'apps', 'web', 'src', 'app', 'layout.tsx'), 'utf8');
    expect(layout).toContain('Private proof-of-income for rental eligibility');
    expect(layout).not.toContain('rental and credit');
  });

  it('keeps one visual blueprint aligned with product, architecture, privacy and delivery truth', () => {
    const blueprint = readFileSync(join(root, 'VISUAL_BLUEPRINT.md'), 'utf8');
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    const architecture = readFileSync(join(root, 'ARCHITECTURE.md'), 'utf8');
    expect(blueprint).toContain('# Gloam Visual Product Blueprint');
    expect(blueprint).toContain('MONTHLY_INCOME_BRL');
    expect(blueprint).toContain('Request-Scoped Contract V1.1');
    expect(blueprint).toContain('Public vs. Private Data');
    expect(blueprint).toContain('Clean Architecture and Dependency Rules');
    expect(blueprint).toContain('Business Rules');
    expect(blueprint).toContain('MVP Delivery Map');
    expect(blueprint).toContain('CURRENT');
    expect(blueprint).toContain('PLANNED');
    expect(blueprint).toContain('BLOCKED');
    expect(blueprint).toContain('Preprod / Lace live');
    expect(blueprint).not.toContain('production ready');
    expect(blueprint).not.toContain('verifier sees only yes/no');
    expect(readme).toContain('[visual product blueprint](./VISUAL_BLUEPRINT.md)');
    expect(architecture).toContain('[VISUAL_BLUEPRINT.md](./VISUAL_BLUEPRINT.md)');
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
    expect(env).toContain('NEXT_PUBLIC_GLOAM_PRODUCT_PROOF_MODE=disabled');
    expect(env).toContain('GLOAM_LOCALNET_HOLDER_ENABLED=false');
    expect(env).toContain('NEXT_PUBLIC_GLOAM_API_URL=');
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
    expect(eslintConfig).toContain('Product holder screens must use lib/holder ports and adapters');
    expect(eslintConfig).toContain('apps/web/src/app/**/page.tsx');
    expect(eslintConfig).toContain('@midnight-ntwrk/*');
    expect(eslintConfig).toContain('@/server/*');
  });

  it('locks the approved Sprint 3 stack and harness without parallel backends', () => {
    const rootPackage = readFileSync(join(root, 'package.json'), 'utf8');
    const webPackage = readFileSync(join(root, 'apps', 'web', 'package.json'), 'utf8');
    const apiPackage = readFileSync(join(root, 'apps', 'api', 'package.json'), 'utf8');
    const architecture = readFileSync(join(root, 'ARCHITECTURE.md'), 'utf8');
    const privacy = readFileSync(join(root, 'PRIVACY.md'), 'utf8');
    const manifests = `${rootPackage}\n${webPackage}\n${apiPackage}`;

    expect(rootPackage).toContain('"node": "22.x"');
    expect(rootPackage).toContain('"mvp:localnet:e2e"');
    expect(webPackage).toContain('"next": "15.5.20"');
    expect(webPackage).toContain('"react": "19.2.7"');
    expect(webPackage).toContain('"react-dom": "19.2.7"');
    expect(apiPackage).toContain('"drizzle-orm": "0.45.2"');
    expect(apiPackage).toContain('"@supabase/supabase-js": "2.110.7"');
    expect(manifests).not.toMatch(/\bprisma\b/i);
    expect(manifests).not.toMatch(/\bneon\b/i);
    expect(manifests).not.toMatch(/\bhusky\b/i);
    expect(architecture).toContain('`PublicClaimReader`');
    expect(architecture).toContain('`pnpm mvp:localnet:e2e`');
    expect(privacy).toMatch(/does\s+not claim attestation-level revocation/);
    expect(privacy).toContain('Lace live remain blocked/unverified');
  });

  it('keeps dev-holder API route failures friendly without raw error logging', () => {
    const attestRoute = readFileSync(join(root, 'apps', 'web', 'src', 'app', 'api', 'dev-holder', 'attest', 'route.ts'), 'utf8');
    const verifyRoute = readFileSync(join(root, 'apps', 'web', 'src', 'app', 'api', 'dev-holder', 'verify', 'route.ts'), 'utf8');
    expect(attestRoute).toContain('Localnet attestation failed.');
    expect(verifyRoute).toContain('Localnet verifier read failed.');
    expect(verifyRoute).toContain('slice(0, 1600)');
    expect(attestRoute).not.toContain('console.error');
    expect(attestRoute).not.toContain("err instanceof Error ? err.message : 'attest failed'");
    expect(verifyRoute).not.toContain("err instanceof Error ? err.message : 'verify failed'");
  });
});
