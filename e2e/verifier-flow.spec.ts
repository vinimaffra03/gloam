import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { signOut } from './helpers/auth.js';
import { activateWithKeyboard, expectHealthyPage, observeRuntime } from './helpers/browser.js';

test.describe.configure({ mode: 'serial' });

function expectSixThousandReais(text: string): void {
  expect(text).toMatch(/R\$\s*6(?:[.,]?000)(?:[.,]00)?/i);
}

async function openDashboard(page: Page): Promise<void> {
  const dashboardLink = page.getByRole('link', { name: /requests|dashboard/i }).first();
  if (await dashboardLink.isVisible()) {
    await activateWithKeyboard(dashboardLink);
  } else {
    await page.goto('/verifier');
  }
  await page.waitForURL(/\/verifier(?:\?|$)/);
}

test('operator creates, reviews, lists and revokes a R$6,000 request', async ({ page }, testInfo) => {
  const runtime = observeRuntime(page);
  page.on('dialog', (dialog) => void dialog.accept());

  await page.goto('/verifier');
  await expect(page.getByRole('heading', { name: 'Verification requests' })).toBeVisible();
  await expectHealthyPage(page);

  const newRequest = page.getByRole('link', { name: /new request|create request/i }).first();
  await activateWithKeyboard(newRequest);
  await page.waitForURL(/\/verifier\/new(?:\?|$)/);

  const threshold = page.getByLabel(/minimum monthly income|income threshold|threshold/i).first();
  await threshold.fill('6000');
  await activateWithKeyboard(page.getByRole('button', { name: /create request/i }));
  await expect(page.getByRole('heading', { name: /share the private holder link/i })).toBeVisible();
  await expect(page).toHaveURL(/\/verifier\/new(?:\?|$)/);

  const holderLink = page.getByRole('textbox', { name: /holder link/i });
  let holderUrlText = await holderLink.inputValue();
  await holderLink.evaluate((element: HTMLInputElement) => { element.value = '[REDACTED]'; });
  const holderUrl = new URL(holderUrlText);
  holderUrlText = '';
  expect(holderUrl.pathname).toMatch(/^\/prove\/[0-9a-f-]+$/i);
  expect(
    /^#token=[A-Za-z0-9_-]+$/.test(holderUrl.hash),
    'The holder URL did not contain one well-formed redacted token fragment.',
  ).toBe(true);
  expect(holderUrl.search).toBe('');
  holderUrl.hash = '';

  const viewRequest = page.getByRole('link', { name: /view request/i });
  const detailHref = await viewRequest.getAttribute('href');
  if (!detailHref) throw new Error('The one-time handoff did not expose a request detail link.');
  const detailPath = new URL(detailHref, page.url()).pathname;
  await activateWithKeyboard(viewRequest);
  await page.waitForURL((url) => url.pathname === detailPath);

  await expect(page.getByText(/R\$\s*6(?:[.,]?000)(?:[.,]00)?/i).first()).toBeVisible();
  const detailText = await page.locator('main').innerText();
  expectSixThousandReais(detailText);
  await expect(page.getByText(/monthly income,?\s*brl/i)).toBeVisible();
  await expect(page.getByText(/pending/i).first()).toBeVisible();
  await expect(page.getByText(/provider/i).first()).toBeVisible();
  await expect(page.getByText(/valid until|expires/i).first()).toBeVisible();
  await expect(page.getByText(/request scope/i)).toBeVisible();
  await expect(page.getByText('REDACTED', { exact: true })).toBeVisible();
  await expect(page.getByText('NOT COLLECTED', { exact: true }).first()).toBeVisible();
  await expectHealthyPage(page);
  await mkdir('e2e/.artifacts/screenshots', { recursive: true });
  await page.screenshot({
    path: `e2e/.artifacts/screenshots/verifier-detail-${testInfo.project.name}.png`,
    fullPage: true,
  });

  await openDashboard(page);
  const requestLink = page.locator(`a[href="${detailPath}"]`).first();
  await expect(requestLink).toBeVisible();
  expectSixThousandReais(await requestLink.locator('xpath=ancestor::tr').innerText());
  await activateWithKeyboard(requestLink);
  await page.waitForURL((url) => url.pathname === detailPath);

  await activateWithKeyboard(page.getByRole('button', { name: /revoke request/i }).first());
  const confirmation = page.getByRole('dialog');
  if (await confirmation.isVisible()) {
    await activateWithKeyboard(confirmation.getByRole('button', { name: /confirm revoke|revoke request/i }));
  }
  await expect(page.getByText(/revoked/i).first()).toBeVisible();
  await expectHealthyPage(page);

  await openDashboard(page);
  const revokedRequest = page.locator(`a[href="${detailPath}"]`).first();
  await expect(revokedRequest).toBeVisible();
  await expect(revokedRequest.locator('xpath=ancestor::tr')).toContainText(/revoked/i);

  if (testInfo.project.name === 'mobile-chromium') {
    await signOut(page);
    await expectHealthyPage(page);
  }
  runtime.assertClean();
});
