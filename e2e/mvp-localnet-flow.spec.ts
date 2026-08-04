import { mkdir } from 'node:fs/promises';
import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsOperator } from './helpers/auth.js';
import {
  activateWithKeyboard,
  expectAccessibleBasics,
  expectHealthyPage,
  observeRuntime,
} from './helpers/browser.js';
import { navigateToPrivateUrl, redactSensitiveText } from './helpers/privacy.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(7 * 60_000);

interface CreatedRequest {
  detailPath: string;
  holderUrl: string;
  requestId: string;
}

interface CompletionObservation {
  status: number;
  outcome?: string;
  code?: string;
}

async function firstVisible(locators: readonly Locator[]): Promise<Locator | null> {
  for (const locator of locators) {
    if ((await locator.count()) > 0 && (await locator.first().isVisible())) return locator.first();
  }
  return null;
}

async function readOneTimeHolderUrl(page: Page): Promise<string> {
  let candidate: Locator | null = null;
  await expect
    .poll(async () => {
      candidate = await firstVisible([
        page.getByRole('textbox', { name: /holder link|proof link|share link/i }),
        page.locator('input[readonly]'),
        page.locator('a[href*="/prove/"][href*="#token="]'),
        page.locator('code').filter({ hasText: /\/prove\// }),
      ]);
      return candidate !== null;
    })
    .toBe(true);

  if (!candidate) throw new Error('The one-time holder link was not rendered.');
  const tagName = await candidate.evaluate((element) => element.tagName.toLowerCase());
  const value =
    tagName === 'input' || tagName === 'textarea'
      ? await candidate.inputValue()
      : (await candidate.getAttribute('href')) ?? (await candidate.textContent()) ?? '';

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('The one-time holder link was malformed. Its value was redacted.');
  }
  if (!/^\/prove\/[0-9a-f-]+$/i.test(url.pathname) || !url.hash.startsWith('#token=')) {
    throw new Error('The one-time holder link did not use the expected fragment-only token format.');
  }
  return url.toString();
}

async function createRequest(
  page: Page,
  threshold: string,
  exerciseCopyButton = false,
): Promise<CreatedRequest> {
  await page.goto('/verifier/new');
  await expect(page.getByRole('heading', { name: /set the eligibility threshold|new request/i })).toBeVisible();
  await page.getByLabel(/minimum monthly threshold|minimum monthly income|income threshold/i).fill(threshold);
  await activateWithKeyboard(page.getByRole('button', { name: /create request/i }));

  const holderUrl = await readOneTimeHolderUrl(page);
  const parsed = new URL(holderUrl);
  const requestId = parsed.pathname.split('/').filter(Boolean).at(-1);
  if (!requestId) throw new Error('The created request did not expose a public request id.');

  const copyButton = page.getByRole('button', { name: /copy.*(?:holder|proof|link)|copy link/i }).first();
  await expect(copyButton).toBeVisible();
  if (exerciseCopyButton) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    try {
      await activateWithKeyboard(copyButton);
      await expect(page.getByRole('status')).toContainText(/copied/i);
    } finally {
      await page.evaluate(() => navigator.clipboard.writeText('')).catch(() => undefined);
    }
  }

  await expect(page.locator('body')).toContainText(/cannot be recovered|shown only once|one-time/i);
  return {
    holderUrl,
    requestId,
    detailPath: `/verifier/${requestId}`,
  };
}

async function expectVerifiedDetail(page: Page): Promise<void> {
  await expect(page.getByText(/^Verified$/i).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/R\$\s*6(?:[.,]?000)(?:[.,]00)?/i).first()).toBeVisible();
  await expect(page.getByText(/provider/i).first()).toBeVisible();
  await expect(page.getByText(/claim key/i).first()).toBeVisible();
  await expect(page.getByText(/verified at|verification time/i).first()).toBeVisible();
  await expect(page.getByText('REDACTED', { exact: true })).toBeVisible();
  await expect(page.getByText('NOT COLLECTED', { exact: true }).first()).toBeVisible();
  const bodyContainsPrivateToken = await page.locator('body').innerText()
    .then((text) => /#token=|holder token/i.test(text));
  expect(bodyContainsPrivateToken, 'Verifier detail rendered private token material.').toBe(false);
  await expectHealthyPage(page);
  await expectAccessibleBasics(page);
}

test('verifier request becomes Verified through an anonymous real localnet proof', async ({ browser, page }) => {
  const operatorRuntime = observeRuntime(page, { strictOrigins: true });
  await loginAsOperator(page);
  await expectAccessibleBasics(page);

  const first = await createRequest(page, '6000', true);
  const second = await createRequest(page, '6250');
  const third = await createRequest(page, '6500');
  third.holderUrl = '';

  await page.goto('/verifier');
  for (const request of [first, second, third]) {
    await expect(page.locator(`a[href="${request.detailPath}"]`).first()).toBeVisible();
  }
  await expectHealthyPage(page);

  await page.goto(first.detailPath);
  const detailContainsPrivateToken = await page.locator('body').innerText()
    .then((text) => /#token=|holder token/i.test(text));
  expect(detailContainsPrivateToken, 'Verifier detail rendered private token material.').toBe(false);

  const holderContext = await browser.newContext({
    ...devices['Desktop Chrome'],
    baseURL: process.env.GLOAM_E2E_WEB_URL,
  });
  const holderPage = await holderContext.newPage();
  const holderRuntime = observeRuntime(holderPage, { strictOrigins: true });
  const completionObservations: CompletionObservation[] = [];
  holderPage.on('response', async (response) => {
    if (response.request().method() !== 'POST' || !/\/complete(?:\?|$)/.test(response.url())) return;
    try {
      const payload = (await response.json()) as { outcome?: unknown; code?: unknown };
      completionObservations.push({
        status: response.status(),
        ...(typeof payload.outcome === 'string' ? { outcome: payload.outcome } : {}),
        ...(typeof payload.code === 'string' ? { code: payload.code } : {}),
      });
    } catch {
      completionObservations.push({ status: response.status() });
    }
  });

  let holderUrl = first.holderUrl;
  try {
    await navigateToPrivateUrl(holderPage, holderUrl, 'Holder-link');
  } finally {
    holderUrl = '';
    first.holderUrl = '';
  }
  await holderPage.waitForFunction(() => window.location.hash === '');
  if (new URL(holderPage.url()).hash !== '') {
    throw new Error('The holder token fragment was not removed immediately after capture.');
  }

  await expect(holderPage.getByRole('heading', { name: /prove.*income|income eligibility/i }).first()).toBeVisible();
  await expect(holderPage.locator('input:not([type="hidden"])')).toHaveCount(0);
  await expect(holderPage.getByText(/R\$\s*6(?:[.,]?000)(?:[.,]00)?/i).first()).toBeVisible();
  await expectAccessibleBasics(holderPage);

  const proveButton = holderPage
    .getByRole('button', { name: /generate proof|prove eligibility|prove income|start proof|continue/i })
    .first();
  await expect(proveButton).toBeVisible({ timeout: 30_000 });
  await activateWithKeyboard(proveButton);

  const successMessage = holderPage
    .getByText(/proof verified|eligibility confirmed|request verified/i)
    .first();
  const holderDeadline = Date.now() + 4 * 60_000;
  while (!(await successMessage.isVisible()) && Date.now() < holderDeadline) {
    const alert = holderPage.locator('.product-holder-live[role="alert"]').first();
    if (await alert.isVisible()) {
      const message = (await alert.textContent())?.trim() || 'Unknown holder error.';
      throw new Error(
        `Holder flow failed: ${redactSensitiveText(message)} Complete responses: ${JSON.stringify(completionObservations)}`,
      );
    }
    await holderPage.waitForTimeout(500);
  }
  await expect(successMessage).toBeVisible();
  await expect
    .poll(
      () => completionObservations.some((observation) => observation.outcome === 'verified'),
      { timeout: 30_000 },
    )
    .toBe(true);
  await expectHealthyPage(holderPage);

  const browserStorageKeys = await holderPage.evaluate(() => [
    ...Object.keys(window.localStorage),
    ...Object.keys(window.sessionStorage),
  ]);
  expect(browserStorageKeys.length, 'Holder browser storage retained private session data.').toBe(0);
  holderRuntime.assertClean();
  await holderContext.close();

  await page.goto(first.detailPath);
  await expectVerifiedDetail(page);
  await mkdir('e2e/.artifacts/screenshots', { recursive: true });
  await page.screenshot({
    path: 'e2e/.artifacts/screenshots/mvp-localnet-verified-desktop.png',
    fullPage: true,
  });

  const mobileHolderContext = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL: process.env.GLOAM_E2E_WEB_URL,
  });
  const mobileHolderPage = await mobileHolderContext.newPage();
  const mobileHolderRuntime = observeRuntime(mobileHolderPage, { strictOrigins: true });
  let mobileHolderUrl = second.holderUrl;
  try {
    await navigateToPrivateUrl(mobileHolderPage, mobileHolderUrl, 'Mobile holder-link');
  } finally {
    mobileHolderUrl = '';
    second.holderUrl = '';
  }
  await mobileHolderPage.waitForFunction(() => window.location.hash === '');
  await expect(mobileHolderPage.getByRole('button', { name: /generate proof/i })).toBeVisible();
  await expectHealthyPage(mobileHolderPage);
  await expectAccessibleBasics(mobileHolderPage);
  await mobileHolderPage.screenshot({
    path: 'e2e/.artifacts/screenshots/mvp-localnet-holder-mobile.png',
    fullPage: true,
  });
  mobileHolderRuntime.assertClean();
  await mobileHolderContext.close();

  await page.setViewportSize(devices['Pixel 7'].viewport);
  await page.goto(first.detailPath);
  await expectVerifiedDetail(page);
  await page.screenshot({
    path: 'e2e/.artifacts/screenshots/mvp-localnet-verified-mobile.png',
    fullPage: true,
  });

  operatorRuntime.assertClean();
});
