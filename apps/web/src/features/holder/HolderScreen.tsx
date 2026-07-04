'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useCredentialBackend, useMockCredentialBackend } from '@/lib/CredentialBackendContext';
import { parseAmount, parsePin, formatAmount } from '@/lib/format';
import { BelowThresholdError, NoAttestationError, ProofReplayError } from '@gloam/domain';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'proved'; threshold: bigint; holderKey: string }
  | { kind: 'rejected'; message: string }
  | { kind: 'error'; message: string };

export function HolderScreen() {
  const backend = useCredentialBackend();
  const mock = useMockCredentialBackend();
  const holders = mock?.listAttestedHolders() ?? [];

  const [holderRef, setHolderRef] = useState('');
  const [threshold, setThreshold] = useState('');
  const [pin, setPin] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [flowMsg, setFlowMsg] = useState<string | undefined>(undefined);

  // Chain-backed modes stream progress (wallet signing, proof generation).
  useEffect(() => {
    backend.setFlowListener?.(setFlowMsg);
    return () => backend.setFlowListener?.(() => undefined);
  }, [backend]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const t = parseAmount(threshold);
    const p = parsePin(pin);
    if (!holderRef.trim() || t === null || t <= 0n || p === null) {
      setStatus({ kind: 'error', message: 'Preencha titular, limiar (> 0) e PIN.' });
      return;
    }
    setStatus({ kind: 'loading' });
    try {
      const result = await backend.proveAtLeast(holderRef, p, t);
      setStatus({ kind: 'proved', threshold: t, holderKey: result.holderKey });
    } catch (err) {
      if (err instanceof BelowThresholdError) {
        setStatus({ kind: 'rejected', message: 'A renda atestada não alcança esse limiar. (Nada sobre o valor real foi revelado.)' });
      } else if (err instanceof NoAttestationError) {
        setStatus({ kind: 'rejected', message: 'Nenhuma atestação para este titular/PIN. Peça ao emissor para atestar e confira o PIN.' });
      } else if (err instanceof ProofReplayError) {
        setStatus({ kind: 'rejected', message: 'Você já emitiu uma prova para esse limiar (anti-replay).' });
      } else {
        setStatus({ kind: 'error', message: err instanceof Error ? err.message : 'Falha ao gerar a prova.' });
      }
    }
  }

  const loading = status.kind === 'loading';

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-step">02 / Titular</span>
        <h2>Provar “renda ≥ limiar”</h2>
        <p>Gere uma prova ZK de que sua renda alcança um limiar — revelando só o limiar, nunca o valor.</p>
      </div>

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="ho-holder">Titular</label>
          <input id="ho-holder" className="input" placeholder="ex.: Ana Souza" list={holders.length ? 'holders' : undefined}
            value={holderRef} onChange={(e) => setHolderRef(e.target.value)} autoComplete="off" />
          {holders.length > 0 && (
            <datalist id="holders">{holders.map((h) => <option key={h} value={h} />)}</datalist>
          )}
        </div>
        <div className="field">
          <label htmlFor="ho-threshold">Limiar a provar (R$)</label>
          <input id="ho-threshold" className="input" inputMode="numeric" placeholder="ex.: 5000" value={threshold}
            onChange={(e) => setThreshold(e.target.value)} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="ho-pin">Seu PIN</label>
          <input id="ho-pin" className="input" inputMode="numeric" placeholder="1–6 dígitos" value={pin}
            onChange={(e) => setPin(e.target.value)} autoComplete="off" />
        </div>
        <button className="btn" type="submit" disabled={loading}>
          {loading ? (
            <><span className="spinner" /> {flowMsg ?? 'Gerando prova ZK… pode levar até 1 min'}</>
          ) : (
            <>Gerar prova ZK</>
          )}
        </button>
      </form>

      {status.kind === 'proved' && (
        <div className="result ok">
          <div className="result-title wow"><span className="status-mark ok">✓</span> Prova gerada 🎉</div>
          <div className="result-body">
            Provado: <strong>renda ≥ {formatAmount(status.threshold)}</strong>. Seu salário real permaneceu{' '}
            <strong>privado</strong> — o verificador só verá o limiar.
          </div>
          <div className="holder-key">
            <span className="k">Sua chave pública (compartilhe com o verificador)</span>
            <code
              className="key-code"
              title="Clique para copiar"
              onClick={() => { void navigator.clipboard?.writeText(status.holderKey); }}
            >
              {status.holderKey}
            </code>
          </div>
        </div>
      )}
      {status.kind === 'rejected' && (
        <div className="result info">
          <div className="result-title muted"><span className="status-mark neutral">–</span> Prova não emitida</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}
      {status.kind === 'error' && (
        <div className="result bad">
          <div className="result-title"><span className="status-mark bad">×</span> Erro</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}

      <div className="privacy-note">
        <span className="note-label">ZK</span>
        <span>A prova revela apenas o booleano “renda ≥ limiar”. O valor nunca sai do seu estado privado.</span>
      </div>
    </section>
  );
}
