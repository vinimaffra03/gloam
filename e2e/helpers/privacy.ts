import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

const projectRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

const REDACTIONS: readonly [RegExp, string][] = [
  [/https?:\/\/[^\s"'<>]*\/auth\/v1\/verify\?[^\s"'<>]*/gi, '[REDACTED_MAGIC_LINK]'],
  [/https?:\/\/[^\s"'<>]*[?&]type=magiclink(?:&[^\s"'<>]*)?/gi, '[REDACTED_MAGIC_LINK]'],
  [/([?&#](?:token|token_hash|access_token|refresh_token|code)=)[^&\s"'<>]*/gi, '$1[REDACTED]'],
  [/(\b(?:authorization|proxy-authorization)\b\s*[:=]\s*)(?:(?:Bearer|Holder)\s+)?[^\s,;"'}]+/gi, '$1[REDACTED]'],
  [/("(?:access_token|refresh_token|provider_token|token|token_hash)"\s*:\s*")[^"]*(")/gi, '$1[REDACTED]$2'],
  [/(\b(?:accessToken|refreshToken|tokenHash|holderToken|magicLink)\b\s*[:=]\s*)[^\s,;"'}]+/gi, '$1[REDACTED]'],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]'],
  [/\b[A-Za-z0-9_-]{43}\b/g, '[REDACTED_HOLDER_TOKEN]'],
  [/\b(?:0x)?[a-f0-9]{64,}\b/gi, '[REDACTED_HASH]'],
];

export function redactSensitiveText(value: unknown): string {
  let redacted = typeof value === 'string' ? value : String(value ?? '');
  for (const [pattern, replacement] of REDACTIONS) {
    redacted = redacted.replace(pattern, replacement);
  }
  return redacted;
}

export async function navigateToPrivateUrl(
  page: Page,
  url: string,
  description: string,
): Promise<void> {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
  } catch {
    throw new Error(`${description} navigation failed; the private URL was redacted.`);
  }
}

export async function cleanupSensitiveArtifacts(root = projectRoot): Promise<void> {
  await Promise.all([
    rm(join(root, 'e2e', '.auth'), { recursive: true, force: true }),
    rm(join(root, 'e2e', '.artifacts', 'test-results'), { recursive: true, force: true }),
  ]);
}
