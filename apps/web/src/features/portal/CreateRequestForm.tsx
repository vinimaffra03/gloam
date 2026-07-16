'use client';

import { useActionState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { INITIAL_ACTION_STATE, type PortalActionState } from './actionState';

interface CreateRequestFormProps {
  action: (state: PortalActionState, formData: FormData) => Promise<PortalActionState>;
}

export function CreateRequestForm({ action }: CreateRequestFormProps) {
  const [state, formAction, pending] = useActionState(action, INITIAL_ACTION_STATE);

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
          <strong>Valid for 7 days</strong>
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
