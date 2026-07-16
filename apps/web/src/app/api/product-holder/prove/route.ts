import { attestationResponseSchema, publicVerificationRequestSchema } from '@gloam/domain';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  localnetProductProofConfig,
  LocalnetProductProofError,
  proveProductRequestOnLocalnet,
} from '@/lib/holder/server/localnetProductProof';

export const runtime = 'nodejs';
export const maxDuration = 300;

const requestSchema = z.object({
  request: publicVerificationRequestSchema,
  attestation: attestationResponseSchema,
  userSecretHex: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();

export async function POST(request: Request): Promise<NextResponse> {
  const config = localnetProductProofConfig();
  if (
    process.env.NODE_ENV !== 'development'
    || process.env.GLOAM_LOCALNET_HOLDER_ENABLED !== 'true'
    || config.network !== 'undeployed'
  ) {
    return NextResponse.json({ code: 'LOCALNET_HOLDER_DISABLED', message: 'Local holder mode is disabled.' }, { status: 404 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ code: 'INVALID_PRIVATE_PROOF_INPUT', message: 'The private proof input is invalid.' }, { status: 400 });
  }

  try {
    const result = await proveProductRequestOnLocalnet({
      config,
      request: parsed.data.request,
      attestation: parsed.data.attestation,
      userSecretHex: parsed.data.userSecretHex,
      signal: request.signal,
    });
    return NextResponse.json(result);
  } catch (error) {
    const known = error instanceof LocalnetProductProofError ? error : null;
    const status = known?.code === 'LOCALNET_PROOF_TIMEOUT'
      ? 504
      : known?.code === 'LOCALNET_PROOF_UNAVAILABLE'
        ? 503
        : known?.code === 'CLAIM_NOT_ACCEPTED' || known?.code === 'ATTESTATION_MISMATCH'
          ? 409
          : 500;
    return NextResponse.json({
      code: known?.code ?? 'LOCALNET_PROOF_FAILED',
      message: known?.message ?? 'The local proof could not be generated.',
    }, { status });
  }
}
