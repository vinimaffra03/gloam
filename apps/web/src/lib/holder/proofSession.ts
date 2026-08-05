import type { AttestationResponse, PublicVerificationRequestDTO } from '@gloam/domain';
import type { HolderProofClient } from './contracts';
import { clearBootstrappedHolderToken } from './holderToken';

interface HolderProofAdapter<TPreflight> {
  deriveClaimKey(userSecret: Uint8Array, requestScope: string): string;
  createClient(preflight: TPreflight, userSecret: Uint8Array): HolderProofClient;
}

interface PrepareHolderProofSessionOptions<TPreflight> {
  request: PublicVerificationRequestDTO;
  preflight(): Promise<TPreflight>;
  loadAdapter(): Promise<HolderProofAdapter<TPreflight>>;
  createSecret(): Uint8Array;
  issueAttestation(claimKey: string): Promise<AttestationResponse>;
}

export interface PreparedHolderProofSession {
  claimKey: string;
  attestation: AttestationResponse;
  proofClient: HolderProofClient;
  userSecret: Uint8Array;
}

export async function prepareHolderProofSession<TPreflight>(
  options: PrepareHolderProofSessionOptions<TPreflight>,
): Promise<PreparedHolderProofSession> {
  const preflight = await options.preflight();
  const adapter = await options.loadAdapter();
  const userSecret = options.createSecret();
  try {
    const claimKey = adapter.deriveClaimKey(userSecret, options.request.requestScope);
    const attestation = await options.issueAttestation(claimKey);
    const proofClient = adapter.createClient(preflight, userSecret);
    return { claimKey, attestation, proofClient, userSecret };
  } catch (error) {
    userSecret.fill(0);
    throw error;
  }
}

export function shouldRetainPreparedProofSession(input: {
  claimBound: boolean;
  proofSubmitted: boolean;
  aborted: boolean;
  retryable: boolean;
}): boolean {
  return input.claimBound && !input.proofSubmitted && !input.aborted && input.retryable;
}

interface MutableReference<T> {
  current: T;
}

interface HolderSessionReferences {
  token: MutableReference<string | null | undefined>;
  api: MutableReference<object | null>;
  wallet: MutableReference<object | null>;
  proof: MutableReference<{ dispose(): Promise<void> } | null>;
  abort: MutableReference<{ abort(): void } | null>;
}

export async function clearHolderSessionReferences(
  references: HolderSessionReferences,
): Promise<void> {
  const proof = references.proof.current;
  const abort = references.abort.current;
  references.token.current = null;
  references.api.current = null;
  references.wallet.current = null;
  references.proof.current = null;
  references.abort.current = null;
  clearBootstrappedHolderToken();
  abort?.abort();
  await proof?.dispose();
}
