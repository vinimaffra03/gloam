import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { loginAsOperator, requestMagicLink } from './helpers/auth.js';
import { expectHealthyPage, observeRuntime } from './helpers/browser.js';

test.describe.configure({ mode: 'serial' });

test('unknown email receives a generic response and cannot establish a session', async ({ page }) => {
  const runtime = observeRuntime(page, {
    allowedConsoleErrors: [/status of 422 \(Unprocessable Entity\)/],
  });

  await requestMagicLink(page, 'unknown@gloam.local');
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByText(/not invited|unknown email|user not found/i)).toHaveCount(0);

  await page.goto('/verifier');
  await page.waitForURL(/\/login(?:\?|$)/);
  await expectHealthyPage(page);
  runtime.assertClean();
});

test('invited operator signs in from Mailpit and sees the empty dashboard', async ({ page }) => {
  const runtime = observeRuntime(page);

  await loginAsOperator(page);
  await expect(page.getByText(/no verification requests|no requests yet/i)).toBeVisible();
  await expectHealthyPage(page);

  await mkdir('e2e/.auth', { recursive: true });
  await page.context().storageState({ path: 'e2e/.auth/operator.json' });
  runtime.assertClean();
});
