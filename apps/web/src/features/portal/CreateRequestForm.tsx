'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { ArrowRight, Check, Copy, ExternalLink, Plus, TriangleAlert } from 'lucide-react';
import { INITIAL_ACTION_STATE, type PortalActionState } from './actionState';
import { formatProtocolDate } from './format';

interface CreateRequestFormProps {
  action: (state: PortalActionState, formData: FormData) => Promise<PortalActionState>;
}

export function CreateRequestForm({ action }: CreateRequestFormProps) {
  const [state, formAction, pending] = useActionState(action, INITIAL_ACTION_STATE);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  async function copyHolderUrl(holderUrl: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(holderUrl);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }
  }

  if (state.status === 'created') {
    return (
      <section className="portal-holder-link-result" aria-labelledby="holder-link-title">
        <div className="portal-holder-link-heading">
          <span className="portal-auth-icon" aria-hidden="true"><Check size={20} /></span>
          <div>
            <p className="portal-eyebrow">Request created</p>
            <h3 id="holder-link-title">Share the private holder link</h3>
          </div>
        </div>
        <p className="portal-holder-link-warning">
          <TriangleAlert size={16} aria-hidden="true" />
          This link cannot be recovered after you leave or reload this page.
        </p>
        <p className="portal-field-help">Valid until {formatProtocolDate(state.validUntil)}.</p>
        <label className="portal-holder-link-label" htmlFor="holder-url">Holder link</label>
        <div className="portal-holder-link-control">
          <input id="holder-url" type="text" value={state.holderUrl} readOnly />
          <button
            className="portal-button portal-button-primary"
            type="button"
            onClick={() => void copyHolderUrl(state.holderUrl)}
            aria-label="Copy holder link"
          >
            {copyStatus === 'copied' ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
            {copyStatus === 'copied' ? 'Copied' : 'Copy holder link'}
          </button>
        </div>
        <p
          className={`portal-form-status ${copyStatus === 'error' ? 'portal-form-status-error' : ''}`}
          role={copyStatus === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {copyStatus === 'copied'
            ? 'Holder link copied. It is ready to share.'
            : copyStatus === 'error'
              ? 'Copy failed. Select the link and copy it manually before leaving.'
              : state.message}
        </p>
        <div className="portal-form-actions">
          <Link className="portal-button portal-button-secondary" href="/verifier">Back to requests</Link>
          <Link className="portal-button portal-button-primary" href={`/verifier/${state.requestId}`}>
            View request <ExternalLink size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form className="portal-form" action={formAction} aria-busy={pending}>
      <div className="portal-field">
        <label htmlFor="threshold">Minimum monthly threshold</label>
        <div className="portal-money-input">
          <span aria-hidden="true">R$</span>
          <input
            id="threshold"
            name="threshold"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="6000"
            pattern="[0-9. ]+"
            aria-describedby="threshold-help validity-help"
            required
            disabled={pending}
          />
        </div>
        <p id="threshold-help" className="portal-field-help">
          Enter whole BRL. Gloam sends the protocol value in cents.
        </p>
      </div>

      <div className="portal-fixed-setting" id="validity-help">
        <div>
          <span className="portal-fixed-label">Request validity</span>
          <strong>Set by the verifier service</strong>
        </div>
        <span className="portal-fixed-value">Fixed</span>
      </div>

      <div className="portal-form-actions">
        <a className="portal-button portal-button-secondary" href="/verifier">Cancel</a>
        <button className="portal-button portal-button-primary" type="submit" disabled={pending}>
          {pending ? <span>Creating request...</span> : <><Plus size={17} aria-hidden="true" /><span>Create request</span></>}
          {!pending && <ArrowRight size={17} aria-hidden="true" />}
        </button>
      </div>

      <p
        className={`portal-form-status ${state.status === 'error' ? 'portal-form-status-error' : ''}`}
        role={state.status === 'error' ? 'alert' : 'status'}
        aria-live="polite"
      >
        {state.message}
      </p>
    </form>
  );
}
