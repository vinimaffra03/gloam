import { attestationResponseSchema, publicVerificationRequestSchema } from '@gloam/domain';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  localnetProductProofConfig,
  LocalnetProductProofError,
  preflightProductRequestOnLocalnet,
  proveProductRequestOnLocalnet,
} from '@/lib/holder/server/localnetProductProof';

export const runtime = 'nodejs';
export const maxDuration = 300;

const requestSchema = z.object({
  request: publicVerificationRequestSchema,
  attestation: attestationResponseSchema,
  userSecretHex: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();

let proofInFlight = false;

function configuredLoopbackOrigin(): string | null {
  const configured = process.env.GLOAM_WEB_ORIGIN?.trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return null;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function enabledConfig() {
  const config = localnetProductProofConfig();
  const origin = configuredLoopbackOrigin();
  if (
    process.env.NODE_ENV !== 'development'
    || process.env.GLOAM_LOCALNET_HOLDER_ENABLED !== 'true'
    || config.network !== 'undeployed'
    || origin === null
  ) return null;
  return { config, origin };
}

function isAllowedLocalRequest(request: Request, expectedOrigin: string): boolean {
  const origin = request.headers.get('origin');
  try {
    const requestUrl = new URL(request.url);
    const expected = new URL(expectedOrigin);
    const requestHost = request.headers.get('host') ?? requestUrl.host;
    if (requestUrl.protocol !== expected.protocol || requestHost !== expected.host) return false;
    if (origin !== null) return origin === expectedOrigin;
    return request.method === 'GET'
      && request.headers.get('sec-fetch-site') === 'same-origin'
      && request.headers.get('x-gloam-localnet-preflight') === '1';
  } catch {
    return false;
  }
}

function errorResponse(error: unknown): NextResponse {
  const known = error instanceof LocalnetProductProofError ? error : null;
  const status = known?.code === 'LOCALNET_PROOF_TIMEOUT'
    ? 504
    : known?.code === 'LOCALNET_PROOF_UNAVAILABLE'
      ? 503
      : known?.code === 'LOCALNET_CONFIG_INVALID' || known?.code === 'LOCALNET_CLI_MISSING'
        ? 503
      : known?.code === 'CLAIM_NOT_ACCEPTED' || known?.code === 'ATTESTATION_MISMATCH'
        ? 409
        : 500;
  return NextResponse.json({
    code: known?.code ?? 'LOCALNET_PROOF_FAILED',
    message: known?.message ?? 'The local proof could not be generated.',
  }, { status });
}

export async function GET(request: Request): Promise<NextResponse> {
  const enabled = enabledConfig();
  if (!enabled) {
    return NextResponse.json({ code: 'LOCALNET_HOLDER_DISABLED', message: 'Local holder mode is disabled.' }, { status: 404 });
  }
  if (!isAllowedLocalRequest(request, enabled.origin)) {
    return NextResponse.json({ code: 'ORIGIN_NOT_ALLOWED', message: 'This proof request origin is not allowed.' }, { status: 403 });
  }
  try {
    await preflightProductRequestOnLocalnet(enabled.config, { signal: request.signal });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const enabled = enabledConfig();
  if (!enabled) {
    return NextResponse.json({ code: 'LOCALNET_HOLDER_DISABLED', message: 'Local holder mode is disabled.' }, { status: 404 });
  }
  if (!isAllowedLocalRequest(request, enabled.origin)) {
    return NextResponse.json({ code: 'ORIGIN_NOT_ALLOWED', message: 'This proof request origin is not allowed.' }, { status: 403 });
  }
  if (proofInFlight) {
    return NextResponse.json({ code: 'LOCALNET_PROOF_BUSY', message: 'A local proof is already running. Try again shortly.' }, { status: 429 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ code: 'INVALID_PRIVATE_PROOF_INPUT', message: 'The private proof input is invalid.' }, { status: 400 });
  }

  proofInFlight = true;
  try {
    const result = await proveProductRequestOnLocalnet({
      config: enabled.config,
      request: parsed.data.request,
      attestation: parsed.data.attestation,
      userSecretHex: parsed.data.userSecretHex,
      signal: request.signal,
    });
    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  } finally {
    proofInFlight = false;
  }
}
