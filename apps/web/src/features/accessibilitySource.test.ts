import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const featuresDir = __dirname;
const appShell = readFileSync(join(featuresDir, 'AppShell.tsx'), 'utf8');
const holder = readFileSync(join(featuresDir, 'holder', 'HolderScreen.tsx'), 'utf8');
const issuer = readFileSync(join(featuresDir, 'issuer', 'IssuerScreen.tsx'), 'utf8');
const verifier = readFileSync(join(featuresDir, 'verifier', 'VerifierScreen.tsx'), 'utf8');

describe('demo UX accessibility guardrails', () => {
  it('uses tab semantics for the issuer-holder-verifier stepper', () => {
    expect(appShell).toContain('role="tablist"');
    expect(appShell).toContain('role="tab"');
    expect(appShell).toContain('role="tabpanel"');
    expect(appShell).toContain('aria-selected');
    expect(appShell).toContain('aria-controls');
    expect(appShell).toContain('onTabKeyDown');
    expect(appShell).toContain('ArrowRight');
    expect(appShell).toContain('Home');
    expect(appShell).toContain('End');
  });

  it('announces loading, async status and errors without raw console-style output', () => {
    for (const source of [issuer, holder, verifier]) {
      expect(source).toContain('aria-busy');
      expect(source).toContain('role="alert"');
    }
    expect(issuer).toContain('Signing income attestation.');
    expect(holder).toContain('Generating ZK proof.');
    expect(verifier).toContain('Checking proven threshold.');
    expect(issuer).toContain('role="status"');
    expect(holder).toContain('aria-live="polite"');
    expect(verifier).toContain('aria-live="polite"');
  });

  it('uses a real copy button for the verifier handoff key', () => {
    expect(holder).toContain('aria-label="Copy public claim key"');
    expect(holder).toContain('navigator.clipboard.writeText');
    expect(holder).not.toMatch(/<code[^>]*onClick/);
  });

  it('keys every verifier read by the exact public request claim', () => {
    expect(verifier).toContain('paste public claim key (64-char hex)');
    expect(verifier).toContain('/^[0-9a-fA-F]{64}$/');
    expect(verifier).toContain('lastClaimKey');
    expect(verifier).toContain('getProvenClaim');
  });

  it('removes PIN from the identity and demo forms', () => {
    expect(issuer).not.toMatch(/\bpin\b|parsePin|setPin/i);
    expect(holder).not.toMatch(/\bpin\b|parsePin|setPin/i);
  });

  it('does not promise a threshold that the issued income may not satisfy', () => {
    expect(issuer).not.toContain('thresholds like income &gt;= R$6,000');
    expect(issuer).toContain('thresholds the credential satisfies');
  });
});
