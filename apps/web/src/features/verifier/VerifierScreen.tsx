'use client';

import { useState, type FormEvent } from 'react';
import { useCredentialBackend, useMockCredentialBackend } from '@/lib/CredentialBackendContext';
import { formatAmount } from '@/lib/format';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; holderRef: string; threshold: bigint }
  | { kind: 'none'; holderRef: string }
  | { kind: 'error'; message: string };

export function VerifierScreen() {
  const backend = useCredentialBackend();
  const mock = useMockCredentialBackend();
  const provers = mock?.listHoldersWithProofs() ?? [];

  const [holderRef, setHolderRef] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const id = holderRef.trim();
    if (!id) return;
    setStatus({ kind: 'loading' });
    try {
      const threshold = await backend.getProvenThreshold(id);
      setStatus(threshold === null ? { kind: 'none', holderRef: id } : { kind: 'found', holderRef: id, threshold });
    } catch (err) {
      setStatus({ kind: 'error', message: err instanceof Error ? err.message : 'Falha na verificação.' });
    }
  }

  const loading = status.kind === 'loading';

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-step">03 / Verificador</span>
        <h2>Verificar prova on-chain</h2>
        <p>Consulte o registro público. Você vê só o maior limiar comprovado — o valor real não existe nesta superfície.</p>
      </div>

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="ve-holder">Identidade do titular</label>
          <input id="ve-holder" className="input"
            placeholder={mock ? 'ex.: Ana Souza' : 'chave pública do titular (hex)'}
            list={provers.length ? 'provers' : undefined}
            value={holderRef} onChange={(e) => setHolderRef(e.target.value)} autoComplete="off" />
          {provers.length > 0 && (
            <datalist id="provers">{provers.map((h) => <option key={h} value={h} />)}</datalist>
          )}
        </div>
        <button className="btn" type="submit" disabled={loading || !holderRef.trim()}>
          {loading ? (<><span className="spinner" /> Verificando</>) : <>Verificar limiar comprovado</>}
        </button>
      </form>

      {status.kind === 'found' && (
        <div className="verify-card">
          <div className="verify-row proof-ok">
            <span className="k">Prova verificada</span>
            <span><span className="status-mark ok">✓</span> Renda ≥ <span className="big-threshold">{formatAmount(status.threshold)}</span></span>
          </div>
          <div className="verify-row"><span className="k">Valor real da renda</span><span className="hidden-value">REDACTED</span></div>
          <div className="verify-row"><span className="k">Atestação original</span><span className="hidden-value">PRIVATE STATE</span></div>
        </div>
      )}
      {status.kind === 'none' && (
        <div className="result info">
          <div className="result-title muted"><span className="status-mark neutral">–</span> Nenhuma prova registrada</div>
          <div className="result-body">
            <strong>{status.holderRef}</strong> ainda não publicou nenhum limiar. Nada a verificar; a renda permanece indisponível.
          </div>
        </div>
      )}
      {status.kind === 'error' && (
        <div className="result bad">
          <div className="result-title"><span className="status-mark bad">×</span> Erro na verificação</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}

      <div className="privacy-note">
        <span className="note-label">LEDGER</span>
        <span>Esta tela lê só o limiar público comprovado. Não há caminho que exponha a renda atestada.</span>
      </div>
    </section>
  );
}
