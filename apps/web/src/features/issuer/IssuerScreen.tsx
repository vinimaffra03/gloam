'use client';

import { useState, type FormEvent } from 'react';
import { useCredentialBackend } from '@/lib/CredentialBackendContext';
import { parseAmount, parsePin, formatAmount } from '@/lib/format';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; holderRef: string; value: bigint }
  | { kind: 'error'; message: string };

export function IssuerScreen() {
  const backend = useCredentialBackend();
  const [holderRef, setHolderRef] = useState('');
  const [income, setIncome] = useState('');
  const [pin, setPin] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = parseAmount(income);
    const p = parsePin(pin);
    if (!holderRef.trim() || value === null || value <= 0n || p === null) {
      setStatus({ kind: 'error', message: 'Preencha titular, renda (> 0) e PIN (1–6 dígitos).' });
      return;
    }
    setStatus({ kind: 'loading' });
    try {
      await backend.attest(holderRef, p, value);
      setStatus({ kind: 'ok', holderRef: holderRef.trim(), value });
    } catch (err) {
      setStatus({ kind: 'error', message: err instanceof Error ? err.message : 'Falha ao atestar.' });
    }
  }

  const loading = status.kind === 'loading';

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-step">01 / Emissor</span>
        <h2>Atestar renda (privada)</h2>
        <p>O emissor assina a renda do titular. O valor fica no estado privado — nada é publicado on-chain.</p>
      </div>

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="is-holder">Titular</label>
          <input id="is-holder" className="input" placeholder="ex.: Ana Souza" value={holderRef}
            onChange={(e) => setHolderRef(e.target.value)} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="is-income">Renda (R$)</label>
          <input id="is-income" className="input" inputMode="numeric" placeholder="ex.: 8500" value={income}
            onChange={(e) => setIncome(e.target.value)} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="is-pin">PIN do titular</label>
          <input id="is-pin" className="input" inputMode="numeric" placeholder="1–6 dígitos" value={pin}
            onChange={(e) => setPin(e.target.value)} autoComplete="off" />
        </div>
        <button className="btn" type="submit" disabled={loading}>
          {loading ? (<><span className="spinner" /> Assinando</>) : <>Atestar renda</>}
        </button>
      </form>

      {status.kind === 'ok' && (
        <div className="result ok">
          <div className="result-title"><span className="status-mark ok">✓</span> Renda atestada em privado</div>
          <div className="result-body">
            <strong>{status.holderRef}</strong> agora tem uma credencial de renda assinada. O valor ({formatAmount(status.value)})
            ficou no estado privado — <strong>nada foi publicado</strong>. O titular já pode provar limiares.
          </div>
        </div>
      )}
      {status.kind === 'error' && (
        <div className="result bad">
          <div className="result-title"><span className="status-mark bad">×</span> Não foi possível atestar</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}

      <div className="privacy-note">
        <span className="note-label">PRIVADO</span>
        <span>A renda entra apenas no estado privado do titular. Só uma atestação assinada existe — nunca o número.</span>
      </div>
    </section>
  );
}
