import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const appDir = __dirname;
const landing = readFileSync(join(appDir, 'page.tsx'), 'utf8');
const demo = readFileSync(join(appDir, 'demo', 'page.tsx'), 'utf8');

describe('public proof-of-income positioning', () => {
  it('leads with the purple landing proof-of-income wedge', () => {
    expect(landing).toContain('Private proof-of-income for rental eligibility');
    expect(landing).toContain('Proptech or tenant screening');
    expect(landing).toContain('Raw income stays hidden; the public claim contains the threshold and request metadata.');
    expect(landing).not.toContain('Only the result is revealed');
    expect(landing).toContain('Run the demo');
  });

  it('keeps the MVP headline focused on proof-of-income, not a generic credential layer', () => {
    const proofIndex = landing.indexOf('Private proof-of-income');
    const layerIndex = landing.indexOf('credential layer');
    expect(proofIndex).toBeGreaterThanOrEqual(0);
    expect(layerIndex === -1 || layerIndex > proofIndex).toBe(true);
  });

  it('does not overclaim production, testnet, or issuer privacy', () => {
    expect(landing).not.toMatch(/production ready/i);
    expect(landing).not.toMatch(/testnet live/i);
    expect(landing).not.toMatch(/who the issuer was/i);
    expect(landing).not.toMatch(/Built for compliance/i);
    expect(landing).not.toMatch(/Developer SDK/i);
    expect(landing).not.toMatch(/Reference verifier/i);
  });

  it('keeps issuer, holder and verifier roles in the right order', () => {
    expect(landing).toContain("Signs the renter's income attestation");
    expect(landing).toContain('Generates a threshold proof');
    expect(landing).toContain('Verifies the proof meets the required threshold');
    expect(landing).not.toMatch(/issuer[^]*generates a proof/i);
    expect(landing).not.toMatch(/receives the proof and presents/i);
  });

  it('lists only validated real-today artifacts', () => {
    expect(landing).toContain('Compact contract');
    expect(landing).toContain('Issuer API');
    expect(landing).toContain('Mock demo');
    expect(landing).toContain('Localnet harness');
    expect(landing).toContain('Real ZK proof path passed');
    expect(landing).toContain('Lace guardrails');
    expect(landing).toContain('Preprod blocked');
    expect(landing).not.toContain('current localnet dust state is blocked');
  });

  it('frames the demo as Ana proving income for a rental threshold', () => {
    expect(demo).toContain('Ana wants to rent a R$2,000 apartment');
    expect(demo).toContain('income &gt;= R$6,000');
    expect(demo).toContain('Issuer signs');
    expect(demo).toContain('Holder proves');
    expect(demo).toContain('Verifier checks');
  });
});
