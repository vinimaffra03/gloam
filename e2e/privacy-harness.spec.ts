import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import playwrightConfig from '../playwright.config.js';
import { cleanupSensitiveArtifacts, redactSensitiveText } from './helpers/privacy.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

test('redacts private links, fragments, hashes, authorization and auth storage', () => {
  const bareHolderToken = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcDE';
  const secrets = [
    'fake-magic-secret',
    'fake-holder-secret',
    '0123456789abcdef'.repeat(4),
    'fake-access-token',
    'fake-refresh-token',
    bareHolderToken,
  ];
  const unsafe = [
    `http://127.0.0.1:44321/auth/v1/verify?token=${secrets[0]}&type=magiclink`,
    `https://gloam.local/prove/request-id#token=${secrets[1]}`,
    `tokenHash=${secrets[2]}`,
    `Authorization: Holder ${secrets[1]}`,
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.fake.signature',
    `{"access_token":"${secrets[3]}","refresh_token":"${secrets[4]}"}`,
    bareHolderToken,
  ].join('\n');

  const redacted = redactSensitiveText(unsafe);
  for (const secret of secrets) {
    expect(redacted.includes(secret), 'Sanitized reporter text retained a private value.').toBe(false);
  }
  expect(redacted).toContain('[REDACTED]');
});

test('all Playwright projects disable automatic sensitive artifacts', () => {
  const unsafeProjects = (playwrightConfig.projects ?? [])
    .filter((project) => {
      const use = project.use ?? {};
      return use.trace !== 'off' || use.video !== 'off' || use.screenshot !== 'off';
    })
    .map((project) => project.name ?? 'unnamed');

  expect(unsafeProjects, 'Every project must disable trace, video, and automatic screenshots.').toEqual([]);
});

test('teardown deletes auth and generated artifacts but preserves explicit safe screenshots', async () => {
  const fixtureRoot = join(root, 'e2e', '.artifacts', `.privacy-harness-${process.pid}`);
  const authFile = join(fixtureRoot, 'e2e', '.auth', 'operator.json');
  const generatedArtifact = join(
    fixtureRoot,
    'e2e',
    '.artifacts',
    'test-results',
    'automatic-trace.zip',
  );
  const safeScreenshot = join(
    fixtureRoot,
    'e2e',
    '.artifacts',
    'screenshots',
    'explicit-safe.png',
  );

  try {
    await mkdir(dirname(authFile), { recursive: true });
    await mkdir(dirname(generatedArtifact), { recursive: true });
    await mkdir(dirname(safeScreenshot), { recursive: true });
    await writeFile(authFile, 'private auth storage');
    await writeFile(generatedArtifact, 'private trace material');
    await writeFile(safeScreenshot, 'safe screenshot fixture');

    await cleanupSensitiveArtifacts(fixtureRoot);

    expect(await exists(authFile), 'Auth storage survived privacy teardown.').toBe(false);
    expect(await exists(generatedArtifact), 'Generated sensitive artifacts survived privacy teardown.').toBe(false);
    expect(await exists(safeScreenshot), 'An explicit safe screenshot was deleted.').toBe(true);
  } finally {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});
