// LOCALNET-ONLY dev-holder route: runs on the demo machine (the holder's own).
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { chainConfig, devAttest } from '@/server/devHolder';

export const runtime = 'nodejs';

const schema = z.object({
  holderRef: z.string().min(1),
  pin: z.number().int().min(0).max(999999),
  income: z.string().regex(/^\d+$/),
});

function logError(err: unknown): void {
  const detail = err instanceof Error ? err.message : String(err);
  console.error('[dev-holder/attest]', detail.slice(0, 1600));
}

export async function POST(req: Request): Promise<NextResponse> {
  if (!chainConfig()) {
    return NextResponse.json({ error: 'dev-holder mode disabled (no localnet config)' }, { status: 403 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 });
  }
  try {
    await devAttest(parsed.data.holderRef, parsed.data.pin, BigInt(parsed.data.income));
    return NextResponse.json({ ok: true });
  } catch (err) {
    logError(err);
    return NextResponse.json(
      { error: 'Localnet attestation failed. Check issuer API and localnet configuration.' },
      { status: 500 },
    );
  }
}
