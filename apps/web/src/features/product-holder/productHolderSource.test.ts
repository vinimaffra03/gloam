import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sourceRoot = join(__dirname, '..', '..');

function source(relativePath: string): string {
  return readFileSync(join(sourceRoot, relativePath), 'utf8');
}

function filesBelow(path: string): string[] {
  return readdirSync(path).flatMap((entry) => {
    const candidate = join(path, entry);
    return statSync(candidate).isDirectory() ? filesBelow(candidate) : [candidate];
  });
}

describe('Sprint 3 product holder source boundaries', () => {
  it('provides a product route separate from the demo', () => {
    expect(existsSync(join(sourceRoot, 'app/prove/[requestId]/page.tsx'))).toBe(true);
    expect(source('app/prove/[requestId]/page.tsx')).toContain('ProductHolderFlow');
    expect(source('app/demo/page.tsx')).toContain('<CredentialBackendProvider>');
  });

  it('keeps product UI free of contract and Midnight runtime imports', () => {
    const featureRoot = join(sourceRoot, 'features/product-holder');
    for (const file of filesBelow(featureRoot).filter((path) => !path.endsWith('.test.ts'))) {
      const contents = readFileSync(file, 'utf8');
      expect(contents, file).not.toMatch(/@gloam\/contract|@midnight-ntwrk/);
      expect(contents, file).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    }
  });

  it('removes the token fragment and keeps the API token out of URLs and storage', () => {
    const flow = source('features/product-holder/ProductHolderFlow.tsx');
    const layout = source('app/layout.tsx');
    const api = source('lib/holder/HolderRequestApiClient.ts');
    expect(layout).toContain('HOLDER_TOKEN_BOOTSTRAP_SCRIPT');
    expect(layout).toContain('await headers()');
    expect(layout).toContain('nonce={nonce}');
    expect(layout).toContain('dangerouslySetInnerHTML');
    expect(layout).toContain('suppressHydrationWarning');
    expect(flow).toContain('consumeBootstrappedHolderToken');
    expect(flow).toContain('captureHolderToken');
    expect(flow).toContain('useLayoutEffect');
    expect(api).toContain('Authorization: `Holder ${this.token}`');
    expect(api).not.toMatch(/[?&]token=|localStorage|sessionStorage|cookie/i);
  });

  it('guards the distinct localnet route by explicit enablement and undeployed network', () => {
    const route = source('app/api/product-holder/prove/route.ts');
    const flow = source('features/product-holder/ProductHolderFlow.tsx');
    const proofMode = source('lib/holder/proofMode.ts');
    expect(route).toContain("GLOAM_LOCALNET_HOLDER_ENABLED !== 'true'");
    expect(route).toContain("network !== 'undeployed'");
    expect(route).toContain("process.env.NODE_ENV !== 'development'");
    expect(flow).toContain('resolveProductProofMode');
    expect(proofMode).toContain("nodeEnvironment === 'development'");
    expect(route).not.toContain('known.details');
    expect(route).not.toContain('console.error');
  });

  it('supports accessible progress, terminal states and explicit wallet selection', () => {
    const flow = source('features/product-holder/ProductHolderFlow.tsx');
    expect(flow).toContain('aria-live="polite"');
    expect(flow).toContain('role="alert"');
    expect(flow).toContain('Choose a wallet');
    expect(flow).toContain('clearHolderSessionReferences');
    expect(flow.match(/await clearSession\(\)/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(flow).toContain('if (abortRef.current === controller) void clearSession()');
    expect(flow).toContain('prepared.userSecret.fill(0)');
    expect(flow).toContain('Check verification again');
    expect(flow).toMatch(/Verified|expired|revoked/);
    expect(flow).not.toMatch(/income.*input|name="income"/i);
  });

  it('checks a reopened bound request without claiming that a proof was submitted', () => {
    const flow = source('features/product-holder/ProductHolderFlow.tsx');
    expect(flow).toContain('metadata.claimKey !== null');
    expect(flow.indexOf('metadata.claimKey !== null')).toBeLessThan(
      flow.indexOf("setPhase('ready')"),
    );
    expect(flow).toContain('private proof state is no longer available');
    expect(flow).not.toContain('An earlier proof is still waiting for the Midnight indexer');
  });

  it('keeps a bound private session in memory for an explicit proof retry', () => {
    const flow = source('features/product-holder/ProductHolderFlow.tsx');
    expect(flow).toContain('preparedProofRef');
    expect(flow).toContain('shouldRetainPreparedProofSession');
    expect(flow).toContain('Retry proof');
  });

  it('preflights the wallet before creating private proof material and caps local CLI time', () => {
    const flow = source('features/product-holder/ProductHolderFlow.tsx');
    const localProof = source('lib/holder/server/localnetProductProof.ts');
    const proofSession = source('lib/holder/proofSession.ts');
    expect(flow).toContain('return walletConnector.preflight(walletId!, controller.signal)');
    expect(proofSession.indexOf('await options.preflight()')).toBeLessThan(
      proofSession.indexOf('options.createSecret()'),
    );
    expect(flow).toContain("import('@/lib/holder/WalletHolderProofClient')");
    expect(flow).not.toContain("import { WalletHolderProofClient }");
    expect(localProof).toContain('MAX_TIMEOUT_MS');
    expect(localProof).toContain('Math.min(parsed, MAX_TIMEOUT_MS)');
  });

  it('keeps wallet browser config build-safe and avoids Node Buffer', () => {
    const wallet = source('lib/holder/WalletHolderProofClient.ts');
    expect(wallet).toContain('process.env.NEXT_PUBLIC_MIDNIGHT_NETWORK');
    expect(wallet).toContain('process.env.NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS');
    expect(wallet).not.toContain('process.env[name]');
    expect(wallet).not.toContain('Buffer.from');
    expect(wallet).toContain('hexToBytes(request.requestScope)');
    expect(wallet).toContain('assertProofSessionActive');
  });
});
