// LOCALNET-ONLY dev-holder route: PUBLIC ledger read via the indexer.
// Wallet-free and privacy-neutral — returns only the proven threshold.
import { NextResponse } from 'next/server';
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
  const key = new URL(req.url).searchParams.get('key');
  if (!key || !/^[0-9a-fA-F]{64}$/.test(key.trim().replace(/^0x/, ''))) {
    return NextResponse.json({ error: 'query param `key` must be a 64-char hex holder key' }, { status: 400 });
  }
  try {
    const threshold = await devVerify(key);
    return NextResponse.json({ ok: true, threshold: threshold === null ? null : threshold.toString() });
  } catch (err) {
    logError(err);
    return NextResponse.json(
      { error: 'Localnet verifier read failed. Check the Midnight indexer and contract address.' },
      { status: 500 },
    );
  }
}
