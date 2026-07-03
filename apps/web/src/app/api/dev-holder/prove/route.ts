// LOCALNET-ONLY dev-holder route: generates the REAL ZK proof on this machine
// through the local proof server. Witness data never reaches the issuer API.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { chainConfig, devProve } from '@/server/devHolder';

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
    const result = devProve(parsed.data.holderRef, parsed.data.pin, BigInt(parsed.data.threshold));
    return NextResponse.json({ ok: true, holderKey: result.holderKey });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'prove failed';
    const code = ['NO_ATTESTATION', 'BELOW_THRESHOLD', 'PROOF_REPLAY'].includes(message) ? message : null;
    return NextResponse.json({ error: message, code }, { status: code ? 409 : 500 });
  }
}
