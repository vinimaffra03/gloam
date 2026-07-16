// DEMO-ONLY localnet adapter. The same-origin dev-holder routes run only on the
// holder's local demo machine and are not a product persistence or wallet API.
import {
  BelowThresholdError,
  NoAttestationError,
  ProofReplayError,
  publicIncomeClaimSchema,
} from '@gloam/domain';
import type {
  AttestResult,
  CredentialBackend,
  DemoPublicIncomeClaim,
  ProveResult,
} from './backend';
import { majorToMinorUnits, minorToMajorUnits, normalizeClaimKey } from './demoContract';

interface ErrorBody {
  error?: string;
  code?: string | null;
}

async function readBody<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // The capped public error below is safer than returning arbitrary response text.
  }
  if (!res.ok) {
    const error = (body ?? {}) as ErrorBody;
    switch (error.code) {
      case 'NO_ATTESTATION':
        throw new NoAttestationError();
      case 'BELOW_THRESHOLD':
        throw new BelowThresholdError();
      case 'PROOF_REPLAY':
        throw new ProofReplayError();
      default:
        throw new Error(error.error ?? `request failed (${res.status})`);
    }
  }
  return body as T;
}

export class MidnightCredentialBackend implements CredentialBackend {
  readonly demoOnly = true as const;
  readonly modeLabel = 'localnet · on-chain';

  async attest(holderRef: string, incomeMajor: bigint): Promise<AttestResult> {
    const response = await fetch('/api/dev-holder/attest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        holderRef,
        incomeMinor: majorToMinorUnits(incomeMajor).toString(),
      }),
    });
    const body = await readBody<{ claimKey: string }>(response);
    return { claimKey: normalizeClaimKey(body.claimKey) };
  }

  async proveAtLeast(holderRef: string, thresholdMajor: bigint): Promise<ProveResult> {
    const response = await fetch('/api/dev-holder/prove', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        holderRef,
        thresholdMinor: majorToMinorUnits(thresholdMajor).toString(),
      }),
    });
    const body = await readBody<{ claimKey: string }>(response);
    return { claimKey: normalizeClaimKey(body.claimKey) };
  }

  async getProvenClaim(claimKey: string): Promise<DemoPublicIncomeClaim | null> {
    const normalized = normalizeClaimKey(claimKey);
    const response = await fetch(`/api/dev-holder/verify?claimKey=${normalized}`);
    const body = await readBody<{ claim: unknown | null }>(response);
    if (body.claim === null) return null;
    const claim = publicIncomeClaimSchema.parse(body.claim);
    return {
      claimKey: claim.claimKey,
      thresholdMajor: minorToMajorUnits(BigInt(claim.thresholdMinor)),
      credentialType: claim.credentialType,
      validUntil: BigInt(claim.validUntil),
      providerId: claim.providerId,
    };
  }
}
