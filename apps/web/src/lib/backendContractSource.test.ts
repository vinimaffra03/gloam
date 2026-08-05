import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const webRoot = join(__dirname, '..', '..');
const backend = readFileSync(join(__dirname, 'backend.ts'), 'utf8');
const mock = readFileSync(join(__dirname, 'mockBackend.ts'), 'utf8');
const lace = readFileSync(join(__dirname, 'laceBackend.ts'), 'utf8');
const devHolder = readFileSync(join(webRoot, 'src', 'server', 'devHolder.ts'), 'utf8');
const attestRoute = readFileSync(join(webRoot, 'src', 'app', 'api', 'dev-holder', 'attest', 'route.ts'), 'utf8');
const proveRoute = readFileSync(join(webRoot, 'src', 'app', 'api', 'dev-holder', 'prove', 'route.ts'), 'utf8');
const verifyRoute = readFileSync(join(webRoot, 'src', 'app', 'api', 'dev-holder', 'verify', 'route.ts'), 'utf8');

describe('demo-only Contract V1.1 seam', () => {
  it('marks CredentialBackend as demo-only and contains no PIN or holder-key API', () => {
    expect(backend).toContain('DEMO-ONLY');
    expect(backend).toContain('readonly demoOnly: true');
    expect(backend).toContain('getProvenClaim');
    expect(backend).not.toMatch(/\bpin\b/i);
    expect(backend).not.toContain('holderKey');
  });

  it('keeps Lace dynamically imported and its localStorage explicitly demo-grade', () => {
    expect(lace).toContain("await import('./lace/chain')");
    expect(lace).toContain('Demo-grade');
  });

  it('keeps the Compact runtime out of the initial mock demo bundle', () => {
    expect(mock).not.toContain("from '@gloam/contract'");
  });

  it('keeps dev-holder localnet-only and accepts only minor-unit wire fields', () => {
    expect(devHolder).toContain('LOCALNET DEMO ONLY');
    expect(attestRoute).toContain('incomeMinor');
    expect(proveRoute).toContain('thresholdMinor');
    expect(attestRoute).not.toMatch(/\bpin\b/i);
    expect(proveRoute).not.toMatch(/\bpin\b/i);
    expect(attestRoute).toContain('assertDevHolderRequestAllowed');
    expect(proveRoute).toContain('assertDevHolderRequestAllowed');
    expect(verifyRoute).toContain('assertDevHolderRequestAllowed');
    expect(devHolder).not.toContain('midnight-wallet-cli@latest');
    expect(devHolder).not.toContain('env: { ...process.env, ...env }');
    expect(proveRoute).not.toContain('err.details');
  });

  it('keeps the verifier portal and Sprint 3 holder proof as separate route surfaces', () => {
    expect(existsSync(join(webRoot, 'src', 'app', 'verifier'))).toBe(true);
    expect(existsSync(join(webRoot, 'src', 'app', 'prove'))).toBe(true);
    expect(readFileSync(join(webRoot, 'src', 'app', 'prove', '[requestId]', 'page.tsx'), 'utf8'))
      .toContain('ProductHolderFlow');
  });
});
