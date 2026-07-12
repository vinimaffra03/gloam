'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useCredentialBackend, useMockCredentialBackend } from '@/lib/CredentialBackendContext';
import { friendlyErrorMessage } from '@/lib/friendlyErrors';
import { parseAmount, parsePin, formatAmount } from '@/lib/format';
import { BelowThresholdError, NoAttestationError, ProofReplayError } from '@gloam/domain';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'proved'; threshold: bigint; holderKey: string }
  | { kind: 'rejected'; message: string }
  | { kind: 'error'; message: string };

interface HolderScreenProps {
  onProofGenerated?: (holderKey: string) => void;
}

export function HolderScreen({ onProofGenerated }: HolderScreenProps) {
  const backend = useCredentialBackend();
  const mock = useMockCredentialBackend();
  const holders = mock?.listAttestedHolders() ?? [];

  const [holderRef, setHolderRef] = useState('Ana Souza');
  const [threshold, setThreshold] = useState('6000');
  const [pin, setPin] = useState('4321');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [flowMsg, setFlowMsg] = useState<string | undefined>(undefined);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    backend.setFlowListener?.(setFlowMsg);
    return () => backend.setFlowListener?.(() => undefined);
  }, [backend]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const t = parseAmount(threshold);
    const p = parsePin(pin);
    if (!holderRef.trim() || t === null || t <= 0n || p === null) {
      setStatus({ kind: 'error', message: 'Fill holder, threshold (> 0), and PIN.' });
      return;
    }
    setStatus({ kind: 'loading' });
    setCopyStatus('idle');
    try {
      const result = await backend.proveAtLeast(holderRef, p, t);
      setStatus({ kind: 'proved', threshold: t, holderKey: result.holderKey });
      onProofGenerated?.(result.holderKey);
    } catch (err) {
      if (err instanceof BelowThresholdError) {
        setStatus({ kind: 'rejected', message: 'The signed income does not meet this threshold. No raw value was revealed.' });
      } else if (err instanceof NoAttestationError) {
        setStatus({ kind: 'rejected', message: 'No attestation for this holder/PIN. Ask the issuer to sign income first.' });
      } else if (err instanceof ProofReplayError) {
        setStatus({ kind: 'rejected', message: 'This exact holder/threshold proof was already issued.' });
      } else {
        setStatus({ kind: 'error', message: friendlyErrorMessage(err, 'Failed to generate proof.') });
      }
    }
  }

  async function copyHolderKey(holderKey: string) {
    try {
      await navigator.clipboard.writeText(holderKey);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  }

  const loading = status.kind === 'loading';

  return (
    <section className="panel" aria-busy={loading}>
      <div className="panel-head">
        <span className="panel-step">02 / Holder</span>
        <h2>Ana proves income &gt;= R$6,000</h2>
        <p>Generate a ZK proof for the rental threshold. The verifier learns the threshold, not the raw income.</p>
      </div>

      <form onSubmit={onSubmit} aria-describedby={status.kind === 'error' ? 'holder-error' : undefined}>
        <div className="field">
          <label htmlFor="ho-holder">Holder</label>
          <input
            id="ho-holder"
            className="input"
            list={holders.length ? 'holders' : undefined}
            value={holderRef}
            onChange={(e) => setHolderRef(e.target.value)}
            autoComplete="off"
          />
          {holders.length > 0 && (
            <datalist id="holders">{holders.map((h) => <option key={h} value={h} />)}</datalist>
          )}
        </div>
        <div className="field">
          <label htmlFor="ho-threshold">Threshold to prove (R$)</label>
          <input
            id="ho-threshold"
            className="input"
            inputMode="numeric"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="ho-pin">Holder PIN</label>
          <input
            id="ho-pin"
            className="input"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoComplete="off"
          />
        </div>
        <button className="btn" type="submit" disabled={loading}>
          {loading ? (
            <><span className="spinner" /> {flowMsg ?? 'Generating ZK proof'}</>
          ) : (
            <>Generate proof</>
          )}
        </button>
        {loading && (
          <span className="sr-only" role="status" aria-live="polite">
            {flowMsg ?? 'Generating ZK proof.'}
          </span>
        )}
      </form>

      {status.kind === 'proved' && (
        <div className="result ok" role="status" aria-live="polite">
          <div className="result-title wow"><span className="status-mark ok">&#10003;</span> Proof generated</div>
          <div className="result-body">
            Proved: <strong>income &gt;= {formatAmount(status.threshold)}</strong>. Ana's exact income stayed private;
            the verifier only sees this threshold.
          </div>
          <div className="holder-key">
            <span className="k">Public holder key for verifier lookup</span>
            <div className="key-copy-row">
              <code className="key-code">{status.holderKey}</code>
              <button
                className="copy-key"
                type="button"
                aria-label="Copy public holder key"
                onClick={() => { void copyHolderKey(status.holderKey); }}
              >
                Copy
              </button>
            </div>
            {copyStatus !== 'idle' && (
              <span className="copy-feedback" role="status" aria-live="polite">
                {copyStatus === 'copied' ? 'Public holder key copied.' : 'Could not copy public holder key.'}
              </span>
            )}
          </div>
        </div>
      )}
      {status.kind === 'rejected' && (
        <div className="result info" role="status" aria-live="polite">
          <div className="result-title muted"><span className="status-mark neutral">-</span> Proof not issued</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}
      {status.kind === 'error' && (
        <div className="result bad" id="holder-error" role="alert">
          <div className="result-title"><span className="status-mark bad">x</span> Error</div>
          <div className="result-body">{status.message}</div>
        </div>
      )}

      <div className="privacy-note">
        <span className="note-label">ZK</span>
        <span>The proof reveals only income &gt;= threshold. Raw income never appears in the verifier surface.</span>
      </div>
    </section>
  );
}
