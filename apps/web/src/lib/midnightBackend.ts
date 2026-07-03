// MidnightCredentialBackend — the REAL chain-backed implementation of the seam.
//
// Localnet dev-holder mode: this class calls same-origin /api/dev-holder routes,
// which run on the demo machine (the holder's own machine). The real ZK proof is
// produced through the LOCAL proof server; witness data never reaches the issuer.
// The Lace/DApp-connector mode (proof fully in-browser for hosted deployments)
// plugs into this same seam next — no screen changes.
import {
  BelowThresholdError,
  NoAttestationError,
  ProofReplayError,
} from '@gloam/domain';
import type { CredentialBackend, ProveResult } from './backend';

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
    // fall through with raw text
  }
  if (!res.ok) {
    const err = (body ?? {}) as ErrorBody;
    switch (err.code) {
      case 'NO_ATTESTATION':
        throw new NoAttestationError();
      case 'BELOW_THRESHOLD':
        throw new BelowThresholdError();
      case 'PROOF_REPLAY':
        throw new ProofReplayError();
      default:
        throw new Error(err.error ?? `request failed (${res.status})`);
    }
  }
  return body as T;
}

export class MidnightCredentialBackend implements CredentialBackend {
  readonly modeLabel = 'localnet · on-chain';

  async attest(holderRef: string, pin: number, value: bigint): Promise<void> {
    const res = await fetch('/api/dev-holder/attest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ holderRef, pin, income: value.toString() }),
    });
    await readBody(res);
  }

  async proveAtLeast(holderRef: string, pin: number, threshold: bigint): Promise<ProveResult> {
    const res = await fetch('/api/dev-holder/prove', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ holderRef, pin, threshold: threshold.toString() }),
    });
    const body = await readBody<{ holderKey: string }>(res);
    return { holderKey: body.holderKey };
  }

  async getProvenThreshold(holderKeyHex: string): Promise<bigint | null> {
    const res = await fetch(`/api/dev-holder/verify?key=${encodeURIComponent(holderKeyHex.trim())}`);
    const body = await readBody<{ threshold: string | null }>(res);
    return body.threshold === null ? null : BigInt(body.threshold);
  }
}
