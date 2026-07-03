import { describe, it, expect } from 'vitest';
import { GloamSimulator } from './credential.simulator.js';

const PIN = 1234n;

describe('Gloam — private provable credentials (proof of income)', () => {
  it('proves income >= threshold and records ONLY the threshold on-chain', () => {
    const sim = new GloamSimulator(5000n, PIN);
    const ledger = sim.proveIncomeAtLeast(PIN, 3000n);

    const holderKey = sim.deriveUserPublicKey(sim.userSecretKey, PIN);
    expect(ledger.provenThreshold.lookup(holderKey)).toEqual(3000n);

    // Privacy: the public ledger never carries the actual income (5000).
    const serialized = JSON.stringify(ledger, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(serialized).not.toContain('5000');
  });

  it('keeps the income private — it lives only in the prover private state', () => {
    const sim = new GloamSimulator(5000n, PIN);
    sim.proveIncomeAtLeast(PIN, 4000n);
    expect(sim.getPrivateState().accruedIncome).toEqual(5000n);
  });

  it('rejects a proof when the threshold exceeds the attested income', () => {
    const sim = new GloamSimulator(5000n, PIN);
    expect(() => sim.proveIncomeAtLeast(PIN, 6000n)).toThrow();
  });

  it('rejects when the income is tampered (issuer signature no longer matches)', () => {
    const sim = new GloamSimulator(5000n, PIN);
    sim.tamperIncome(9999n); // claim a higher income without a valid attestation
    expect(() => sim.proveIncomeAtLeast(PIN, 6000n)).toThrow();
  });

  it('blocks replay of the same (holder, threshold) attestation', () => {
    const sim = new GloamSimulator(5000n, PIN);
    sim.proveIncomeAtLeast(PIN, 3000n);
    expect(() => sim.proveIncomeAtLeast(PIN, 3000n)).toThrow();
  });

  it('keeps the HIGHEST proven threshold, regardless of proof order', () => {
    const sim = new GloamSimulator(5000n, PIN);
    const holderKey = sim.deriveUserPublicKey(sim.userSecretKey, PIN);

    sim.proveIncomeAtLeast(PIN, 4000n);
    expect(sim.getLedger().provenThreshold.lookup(holderKey)).toEqual(4000n);

    // Proving a LOWER threshold afterwards must not lower the public record.
    sim.proveIncomeAtLeast(PIN, 3000n);
    expect(sim.getLedger().provenThreshold.lookup(holderKey)).toEqual(4000n);
  });
});
