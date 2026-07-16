'use client';

import { useActionState, useEffect, useRef } from 'react';
import { Ban, TriangleAlert } from 'lucide-react';
import { INITIAL_ACTION_STATE, type PortalActionState } from './actionState';

interface RevokeRequestFormProps {
  action: (state: PortalActionState, formData: FormData) => Promise<PortalActionState>;
  requestId: string;
}

export function RevokeRequestForm({ action, requestId }: RevokeRequestFormProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(action, INITIAL_ACTION_STATE);

  useEffect(() => {
    if (state.status === 'success') dialogRef.current?.close();
  }, [state.status]);

  return (
    <div className="portal-revoke">
      <button
        className="portal-button portal-button-danger"
        type="button"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Ban size={16} aria-hidden="true" />
        <span>Revoke request</span>
      </button>

      <dialog ref={dialogRef} className="portal-dialog" aria-labelledby="revoke-title">
        <div className="portal-dialog-heading">
          <TriangleAlert size={20} aria-hidden="true" />
          <h2 id="revoke-title">Revoke this request?</h2>
        </div>
        <p>This action is final. The request can no longer be completed.</p>
        <form action={formAction} aria-busy={pending}>
          <input type="hidden" name="requestId" value={requestId} />
          <div className="portal-dialog-actions">
            <button
              className="portal-button portal-button-secondary"
              type="button"
              onClick={() => dialogRef.current?.close()}
              disabled={pending}
            >
              Keep request
            </button>
            <button className="portal-button portal-button-danger" type="submit" disabled={pending}>
              {pending ? 'Revoking...' : 'Confirm revoke'}
            </button>
          </div>
        </form>
      </dialog>

      <p
        className={`portal-form-status ${state.status === 'error' ? 'portal-form-status-error' : ''}`}
        role={state.status === 'error' ? 'alert' : 'status'}
        aria-live="polite"
      >
        {state.message}
      </p>
    </div>
  );
}
