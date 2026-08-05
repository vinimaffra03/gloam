export type PortalActionState =
  | { status: 'idle' | 'error' | 'success'; message: string }
  | {
      status: 'created';
      message: string;
      requestId: string;
      holderUrl: string;
      validUntil: string;
    };

export const INITIAL_ACTION_STATE: PortalActionState = { status: 'idle', message: '' };
