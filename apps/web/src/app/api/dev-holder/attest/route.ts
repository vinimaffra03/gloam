// LOCALNET-ONLY dev-holder route: runs on the demo machine (the holder's own).
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { chainConfig, devAttest } from '@/server/devHolder';
import { assertDevHolderRequestAllowed } from '@/server/devHolderSecurity';

export const runtime = 'nodejs';

const schema = z.object({
  holderRef: z.string().min(1),
  incomeMinor: z.string().regex(/^[1-9]\d*$/),
});

export async function POST(req: Request): Promise<NextResponse> {
  const config = chainConfig();
  try {
    assertDevHolderRequestAllowed(req, process.env, config?.network);
  } catch {
    return NextResponse.json({ error: 'dev-holder mode disabled' }, { status: 403 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 });
  }
  try {
    const result = await devAttest(parsed.data.holderRef, BigInt(parsed.data.incomeMinor));
    return NextResponse.json({ ok: true, claimKey: result.claimKey });
  } catch {
    return NextResponse.json(
      { error: 'Localnet attestation failed. Check issuer API and localnet configuration.' },
      { status: 500 },
    );
  }
}
