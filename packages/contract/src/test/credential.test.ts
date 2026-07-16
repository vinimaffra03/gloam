import { describe, expect, it } from 'vitest';
import { GloamSimulator } from './credential.simulator.js';

const REQUEST_A = new Uint8Array(32).fill(0x11);
const REQUEST_B = new Uint8Array(32).fill(0x22);
const INCOME_MINOR = 850_000n;
const THRESHOLD_MINOR = 600_000n;
const MONTHLY_INCOME_BRL = 1n;
const VALID_UNTIL = 2_000_000_000n;

describe('Gloam Contract V1.1 - request-scoped proof of monthly BRL income', () => {
  it('derives a different public claim key for every request scope', () => {
    const sim = new GloamSimulator({ requestScope: REQUEST_A });

    const claimA = sim.deriveClaimKey(sim.userSecretKey, REQUEST_A);
    const claimB = sim.deriveClaimKey(sim.userSecretKey, REQUEST_B);

    expect(claimA).not.toEqual(claimB);
  });

  it('records only the request-scoped public claim metadata', () => {
    const sim = new GloamSimulator({
      incomeMinor: INCOME_MINOR,
      requestScope: REQUEST_A,
      credentialType: MONTHLY_INCOME_BRL,
      validUntil: VALID_UNTIL,
    });

    const ledger = sim.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR);
    const claimKey = sim.deriveClaimKey(sim.userSecretKey, REQUEST_A);

    expect(ledger.provenClaims.lookup(claimKey)).toEqual({
      thresholdMinor: THRESHOLD_MINOR,
      credentialType: MONTHLY_INCOME_BRL,
      validUntil: VALID_UNTIL,
      providerId: 1n,
    });

    const serialized = JSON.stringify(ledger, (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    expect(serialized).not.toContain(INCOME_MINOR.toString());
  });

  it('rejects a threshold above the issuer-attested income', () => {
    const sim = new GloamSimulator({ incomeMinor: INCOME_MINOR, requestScope: REQUEST_A });

    expect(() => sim.proveIncomeAtLeast(REQUEST_A, INCOME_MINOR + 1n)).toThrow();
  });

  it.each([
    ['income', (sim: GloamSimulator) => sim.tamperIncome(INCOME_MINOR + 1n)],
    ['credential type', (sim: GloamSimulator) => sim.tamperCredentialType(2n)],
    ['validity', (sim: GloamSimulator) => sim.tamperValidUntil(VALID_UNTIL + 1n)],
  ])('rejects a tampered signed %s field', (_field, tamper) => {
    const sim = new GloamSimulator({
      incomeMinor: INCOME_MINOR,
      requestScope: REQUEST_A,
      credentialType: MONTHLY_INCOME_BRL,
      validUntil: VALID_UNTIL,
    });

    tamper(sim);
    expect(() => sim.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR)).toThrow();
  });

  it('rejects using an attestation for a different request scope', () => {
    const sim = new GloamSimulator({ requestScope: REQUEST_A });

    expect(() => sim.proveIncomeAtLeast(REQUEST_B, THRESHOLD_MINOR)).toThrow();
  });

  it('blocks replay of the same request claim', () => {
    const sim = new GloamSimulator({ requestScope: REQUEST_A });

    sim.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR);
    expect(() => sim.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR)).toThrow();
  });

  it('allows the same holder and threshold for a separate request', () => {
    const sim = new GloamSimulator({ requestScope: REQUEST_A });
    const claimA = sim.deriveClaimKey(sim.userSecretKey, REQUEST_A);
    sim.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR);

    sim.issueAttestation({ requestScope: REQUEST_B });
    const claimB = sim.deriveClaimKey(sim.userSecretKey, REQUEST_B);
    const ledger = sim.proveIncomeAtLeast(REQUEST_B, THRESHOLD_MINOR);

    expect(claimA).not.toEqual(claimB);
    expect(ledger.provenClaims.lookup(claimA).thresholdMinor).toBe(THRESHOLD_MINOR);
    expect(ledger.provenClaims.lookup(claimB).thresholdMinor).toBe(THRESHOLD_MINOR);
  });

  it('rejects zero validity and an unregistered attestation provider', () => {
    const zeroValidity = new GloamSimulator({ requestScope: REQUEST_A, validUntil: 0n });
    expect(() => zeroValidity.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR)).toThrow();

    const unknownProvider = new GloamSimulator({ requestScope: REQUEST_A });
    unknownProvider.issueAttestation({ requestScope: REQUEST_A, providerId: 2n });
    expect(() => unknownProvider.proveIncomeAtLeast(REQUEST_A, THRESHOLD_MINOR)).toThrow();
  });
});
