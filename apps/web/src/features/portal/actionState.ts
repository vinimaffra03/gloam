export interface PortalActionState {
  status: 'idle' | 'error' | 'success';
  message: string;
}

export const INITIAL_ACTION_STATE: PortalActionState = { status: 'idle', message: '' };
