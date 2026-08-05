'use server';

import { createVerificationRequestRequestSchema } from '@gloam/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { PortalActionState } from '@/features/portal/actionState';
import { InvalidBrlAmountError, parseWholeBrlToMinor } from '@/lib/brl';
import { requireVerifierSession } from '@/lib/auth';
import {
  createAuthenticatedVerificationApiClient,
  VerificationApiError,
} from '@/lib/verificationApi';

function actionError(error: unknown): PortalActionState {
  if (error instanceof InvalidBrlAmountError) {
    return { status: 'error', message: error.message };
  }
  if (error instanceof VerificationApiError) {
    if (error.status === 409) return { status: 'error', message: 'This request is no longer pending.' };
    if (error.status === 403) return { status: 'error', message: 'Your workspace access could not be confirmed.' };
    return { status: 'error', message: error.message };
  }
  return { status: 'error', message: 'The action could not be completed. Please try again.' };
}

export async function createRequestAction(
  _state: PortalActionState,
  formData: FormData,
): Promise<PortalActionState> {
  try {
    const thresholdMinor = parseWholeBrlToMinor(String(formData.get('threshold') ?? ''));
    const input = createVerificationRequestRequestSchema.parse({ thresholdMinor });
    const api = await createAuthenticatedVerificationApiClient();
    const response = await api.createRequest(input.thresholdMinor);
    revalidatePath('/verifier');
    return {
      status: 'created',
      message: 'Request created. Copy the holder link before leaving this page.',
      requestId: response.request.id,
      holderUrl: response.holderUrl,
      validUntil: response.request.validUntil,
    };
  } catch (error) {
    return actionError(error);
  }
}

export async function revokeRequestAction(
  _state: PortalActionState,
  formData: FormData,
): Promise<PortalActionState> {
  const requestId = String(formData.get('requestId') ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
    return { status: 'error', message: 'The request identifier is invalid.' };
  }

  try {
    const api = await createAuthenticatedVerificationApiClient();
    await api.revokeRequest(requestId);
    revalidatePath('/verifier');
    revalidatePath(`/verifier/${requestId}`);
    return { status: 'success', message: 'Request revoked.' };
  } catch (error) {
    return actionError(error);
  }
}

export async function signOutAction(): Promise<void> {
  const { supabase } = await requireVerifierSession();
  await supabase.auth.signOut();
  redirect('/login');
}
