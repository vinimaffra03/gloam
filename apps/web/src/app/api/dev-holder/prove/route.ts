// LOCALNET-ONLY dev-holder route: generates the REAL ZK proof on this machine
// through the local proof server. Witness data never reaches the issuer API.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { chainConfig, devProve, DevHolderError } from '@/server/devHolder';

export const runtime = 'nodejs';
// Proof generation can take tens of seconds.
export const maxDuration = 300;

const schema = z.object({
  holderRef: z.string().min(1),
  pin: z.number().int().min(0).max(999999),
  threshold: z.string().regex(/^\d+$/),
});

export async function POST(req: Request): Promise<NextResponse> {
  if (!chainConfig()) {
    return NextResponse.json({ error: 'dev-holder mode disabled (no localnet config)' }, { status: 403 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 });
  }
  try {
    const result = await devProve(parsed.data.holderRef, parsed.data.pin, BigInt(parsed.data.threshold));
    return NextResponse.json({ ok: true, holderKey: result.holderKey });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'prove failed';
    const code = err instanceof DevHolderError ? err.code : null;
    if (err instanceof DevHolderError && err.details) {
      console.error(`[dev-holder/prove] ${err.code}: ${err.details.slice(-1200)}`);
    }
    const status = code === 'LOCALNET_PROOF_TIMEOUT'
      ? 504
      : code === 'LOCALNET_PROOF_UNAVAILABLE'
        ? 503
        : ['NO_ATTESTATION', 'BELOW_THRESHOLD', 'PROOF_REPLAY'].includes(code ?? '')
          ? 409
          : 500;
    return NextResponse.json({ error: message, code }, { status });
  }
}
