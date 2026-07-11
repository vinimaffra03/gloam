'use client';

import { useState, type FormEvent } from 'react';
import { useCredentialBackend } from '@/lib/CredentialBackendContext';
import { friendlyErrorMessage } from '@/lib/friendlyErrors';
import { parseAmount, parsePin, formatAmount } from '@/lib/format';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; holderRef: string; value: bigint }
  | { kind: 'error'; message: string };

export function IssuerScreen() {
  const backend = useCredentialBackend();
  const [holderRef, setHolderRef] = useState('Ana Souza');
  const [income, setIncome] = useState('8500');
  const [pin, setPin] = useState('4321');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = parseAmount(income);
    const p = parsePin(pin);
    if (!holderRef.trim() || value === null || value <= 0n || p === null) {
      setStatus({ kind: 'error', message: 'Fill holder, income (> 0), and a 1-6 digit PIN.' });
      return;
    }
    setStatus({ kind: 'loading' });
    try {
      await backend.attest(holderRef, p, value);
      setStatus({ kind: 'ok', holderRef: holderRef.trim(), value });
    } catch (err) {
      setStatus({ kind: 'error', message: friendlyErrorMessage(err, 'Failed to issue attestation.') });
    }
  }

  const loading = status.kind === 'loading';

  return (
    <section className="panel" aria-busy={loading}>
      <div className="panel-head">
        <span className="panel-step">01 / Issuer</span>
        <h2>Employer/payroll signs income</h2>
        <p>The issuer signs Ana's income. The value stays in private holder state and is not published on-chain.</p>
      </div>

      <form onSubmit={onSubmit} aria-describedby={status.kind === 'error' ? 'issuer-error' : undefined}>
        <div className="field">
          <label htmlFor="is-holder">Holder</label>
          <input
            id="is-holder"
            className="input"
            value={holderRef}
            onChange={(e) => setHolderRef(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="is-income">Income (R$)</label>
          <input
            id="is-income"
            className="input"
            inputMode="numeric"
            value={income}
            onChange={(e) => setIncome(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="is-pin">Holder PIN</label>
          <input
            id="is-pin"
            className="input"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoComplete="off"
          />
        </div>
        <button className="btn" type="submit" disabled={loading}>
          {loading ? (<><span className="spinner" /> Signing</>) : <>Issue private income attestation</>}
        </button>
        {loading && (
          <span className="sr-only" role="status" aria-live="polite">
            Signing income attestation.
          </span>
        )}
      </form>

      {status.kind === 'ok' && (
        <div className="result ok" role="status" aria-live="polite">
          <div className="result-title"><span className="status-mark ok">&#10003;</span> Income attested privately</div>
          <div className="result-body">
            <strong>{status.holderRef}</strong> now has a signed income credential. The value ({formatAmount(status.value)})
            stays private; the holder can prove thresholds like income &gt;= R$6,000.
          </div>
        </div>
      )}
      {status.kind === 'error' && (
        <div className="result bad" id="issuer-error" role="alert">
          <div className="result-title"><span className="status-mark bad">x</span> Could not attest</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}

      <div className="privacy-note">
        <span className="note-label">ISSUER</span>
        <span>The issuer receives the value to sign it in this demo. It does not generate proofs or publish the raw value.</span>
      </div>
    </section>
  );
}
