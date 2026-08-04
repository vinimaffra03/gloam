import { z } from 'zod';
import type { AttestationResponse, PublicVerificationRequestDTO } from '@gloam/domain';
import { assertAttestationMatches, bytesToHex, deriveHolderClaimKey } from './claim';
import type { HolderProofClient } from './contracts';

const proofResponseSchema = z.object({
  claimKey: z.string().regex(/^[0-9a-f]{64}$/),
  transactionId: z.string().min(1).optional(),
}).strict();

export class LocalnetHolderProofClient implements HolderProofClient {
  private disposed = false;

  constructor(
    private readonly userSecret: Uint8Array,
    private readonly fetcher: typeof fetch = fetch.bind(globalThis),
  ) {}

  async prove(
    request: PublicVerificationRequestDTO,
    attestation: AttestationResponse,
    options: { onProgress(message: string): void; signal?: AbortSignal },
  ): Promise<{ claimKey: string; transactionId?: string }> {
    if (this.disposed) throw new Error('The private proof session has already been cleared.');
    const claimKey = deriveHolderClaimKey(this.userSecret, request.requestScope);
    assertAttestationMatches(request, attestation, claimKey);
    options.onProgress('Generating the localnet zero-knowledge proof...');

    let response: Response;
    try {
      response = await this.fetcher('/api/product-holder/prove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request,
          attestation,
          userSecretHex: bytesToHex(this.userSecret),
        }),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new Error('The local proof service is unavailable. Check Docker and the Midnight localnet.');
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = z.object({ message: z.string() }).safeParse(payload);
      throw new Error(message.success ? message.data.message : 'The local proof could not be generated.');
    }
    const parsed = proofResponseSchema.safeParse(payload);
    if (!parsed.success || parsed.data.claimKey !== claimKey) {
      throw new Error('The local proof service returned an invalid result.');
    }
    options.onProgress('Proof submitted. Waiting for the indexer...');
    return parsed.data.transactionId
      ? { claimKey: parsed.data.claimKey, transactionId: parsed.data.transactionId }
      : { claimKey: parsed.data.claimKey };
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.userSecret.fill(0);
  }
}
