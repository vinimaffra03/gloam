// LOCALNET-ONLY dev-holder route: reads one exact public request claim.
import { NextResponse } from 'next/server';
import { ClaimKey, credentialTypeFromCode, publicIncomeClaimSchema } from '@gloam/domain';
import { chainConfig, devVerify } from '@/server/devHolder';

export const runtime = 'nodejs';

function logError(err: unknown): void {
  const detail = err instanceof Error ? err.message : String(err);
  console.error('[dev-holder/verify]', detail.slice(0, 1600));
}

export async function GET(req: Request): Promise<NextResponse> {
  if (!chainConfig()) {
    return NextResponse.json({ error: 'dev-holder mode disabled (no localnet config)' }, { status: 403 });
  }

  const rawClaimKey = new URL(req.url).searchParams.get('claimKey');
  let claimKey: string;
  try {
    claimKey = ClaimKey.fromHex(rawClaimKey ?? '').toHex();
  } catch {
    return NextResponse.json(
      { error: 'query param `claimKey` must be a 32-byte hex claim key' },
      { status: 400 },
    );
  }

  try {
    const claim = await devVerify(claimKey);
    if (claim === null) return NextResponse.json({ ok: true, claim: null });

    const credentialType = credentialTypeFromCode(Number(claim.credentialType));
    if (!credentialType) throw new Error(`Unsupported credential type: ${claim.credentialType}`);
    const response = publicIncomeClaimSchema.parse({
      claimKey,
      thresholdMinor: claim.thresholdMinor.toString(),
      credentialType,
      validUntil: claim.validUntil.toString(),
      providerId: Number(claim.providerId),
    });
    return NextResponse.json({ ok: true, claim: response });
  } catch (err) {
    logError(err);
    return NextResponse.json(
      { error: 'Localnet verifier read failed. Check the Midnight indexer and contract address.' },
      { status: 500 },
    );
  }
}
