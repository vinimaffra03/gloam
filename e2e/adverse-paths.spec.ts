import { expect, test, type Page } from '@playwright/test';
import {
  activateWithKeyboard,
  expectAccessibleBasics,
  expectHealthyPage,
  observeRuntime,
} from './helpers/browser.js';
import { navigateToPrivateUrl } from './helpers/privacy.js';

const REQUEST_ID = '11111111-2222-4333-8444-555555555555';
const PRIVATE_TOKEN = 'e2e-private-holder-value';
const API_ORIGIN = process.env.GLOAM_E2E_API_URL ?? 'http://127.0.0.1:3001';
const REQUEST_URL = `${API_ORIGIN}/v1/public/verification-requests/${REQUEST_ID}`;

type RenderedStatus = 'pending' | 'verified' | 'expired' | 'revoked';

interface RequestObservation {
  count: number;
  holderAuthorizationAccepted: boolean;
}

function requestPayload(status: RenderedStatus, claimKey: string | null = null) {
  return {
    id: REQUEST_ID,
    status,
    credentialType: 'MONTHLY_INCOME_BRL',
    thresholdMinor: '600000',
    requestScope: '11'.repeat(32),
    providerId: 1,
    validUntil: '4102444800',
    claimKey,
  };
}

async function mockRequest(
  page: Page,
  status: RenderedStatus,
  options: { claimKey?: string | null; responseStatus?: number; errorCode?: string } = {},
): Promise<RequestObservation> {
  const observation: RequestObservation = {
    count: 0,
    holderAuthorizationAccepted: false,
  };
  await page.route(REQUEST_URL, async (route) => {
    observation.count += 1;
    observation.holderAuthorizationAccepted =
      route.request().headers().authorization === `Holder ${PRIVATE_TOKEN}`;

    if (options.responseStatus) {
      await route.fulfill({
        status: options.responseStatus,
        contentType: 'application/json',
        body: JSON.stringify({
          code: options.errorCode ?? 'INVALID_HOLDER_TOKEN',
          message: 'The private holder link is invalid or no longer available.',
        }),
      });
      return;
    }

    await route.fulfill({ json: requestPayload(status, options.claimKey ?? null) });
  });
  return observation;
}

async function openPrivateRequest(page: Page): Promise<void> {
  let privatePath = `/prove/${REQUEST_ID}#token=${PRIVATE_TOKEN}`;
  try {
    await navigateToPrivateUrl(page, privatePath, 'Holder-link');
  } finally {
    privatePath = '';
  }
  await page.waitForFunction(() => window.location.hash === '');
  expect(
    await page.evaluate(() => window.location.hash === ''),
    'The holder fragment was not removed after capture.',
  ).toBe(true);
}

async function expectSafeRenderedPage(page: Page): Promise<void> {
  const bodyText = await page.locator('body').innerText();
  const leakedPrivateValue = bodyText.includes(PRIVATE_TOKEN) || bodyText.includes('#token=');
  expect(leakedPrivateValue, 'The rendered holder page exposed private link material.').toBe(false);
  await expectAccessibleBasics(page);
  await expectHealthyPage(page);
}

function adverseRuntime(page: Page) {
  return observeRuntime(page, {
    strictOrigins: true,
    allowedConsoleErrors: [/status of (?:401|503)/i],
    allowedHttpErrors: [/^http-503: POST .*\/complete$/i],
  });
}

test.describe.configure({ mode: 'serial' });

test('missing holder fragment renders a safe terminal message without calling the API', async ({ page }) => {
  const runtime = adverseRuntime(page);
  let publicRequests = 0;
  page.on('request', (request) => {
    if (request.url().startsWith(REQUEST_URL)) publicRequests += 1;
  });

  await page.goto(`/prove/${REQUEST_ID}`);

  await expect(page.getByRole('heading', { name: 'Unable to continue' })).toBeVisible();
  await expect(page.locator('.product-holder-live[role="alert"]')).toContainText(/needs the private holder link/i);
  expect(publicRequests, 'A holder API call occurred without a private fragment.').toBe(0);
  await expectSafeRenderedPage(page);
  runtime.assertClean();
});

test('invalid holder token renders a generic unavailable-link error', async ({ page }) => {
  const runtime = adverseRuntime(page);
  const observation = await mockRequest(page, 'pending', {
    responseStatus: 401,
    errorCode: 'INVALID_HOLDER_TOKEN',
  });

  await openPrivateRequest(page);

  await expect(page.getByRole('heading', { name: 'Unable to continue' })).toBeVisible();
  await expect(page.locator('.product-holder-live[role="alert"]')).toContainText(/invalid or no longer available/i);
  expect(observation.count, 'The invalid-link state did not make exactly one metadata request.').toBe(1);
  expect(
    observation.holderAuthorizationAccepted,
    'The holder request did not use the expected private authorization boundary.',
  ).toBe(true);
  await expectSafeRenderedPage(page);
  runtime.assertClean();
});

for (const status of ['expired', 'revoked'] as const) {
  test(`${status} request renders its terminal state without a proof action`, async ({ page }) => {
    const runtime = adverseRuntime(page);
    const observation = await mockRequest(page, status);

    await openPrivateRequest(page);

    await expect(page.getByRole('status')).toContainText(new RegExp(status, 'i'));
    await expect(page.getByRole('button', { name: /generate proof/i })).toHaveCount(0);
    expect(observation.count, 'The terminal state made an unexpected number of metadata requests.').toBe(1);
    expect(
      observation.holderAuthorizationAccepted,
      'The holder request did not use the expected private authorization boundary.',
    ).toBe(true);
    await expectSafeRenderedPage(page);
    runtime.assertClean();
  });
}

test('no compatible wallet renders a keyboard-reachable recovery message', async ({ page }) => {
  const runtime = adverseRuntime(page);
  const observation = await mockRequest(page, 'pending');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'midnight', { configurable: true, value: {} });
  });

  await openPrivateRequest(page);
  const generateProof = page.getByRole('button', { name: /generate proof/i });
  await expect(generateProof).toBeVisible();
  await activateWithKeyboard(generateProof);

  await expect(page.locator('.product-holder-live[role="alert"]')).toContainText(/no Midnight wallet was found/i);
  expect(observation.count, 'Wallet discovery made an unexpected metadata request.').toBe(1);
  await expectSafeRenderedPage(page);
  runtime.assertClean();
});

test('unavailable completion renders a focusable indexer retry', async ({ page }) => {
  const runtime = adverseRuntime(page);
  const observation = await mockRequest(page, 'pending', { claimKey: '22'.repeat(32) });
  let completionAttempts = 0;
  await page.route(`${REQUEST_URL}/complete`, async (route) => {
    completionAttempts += 1;
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'CHAIN_READ_UNAVAILABLE',
        message: 'The chain reader is unavailable.',
      }),
    });
  });

  await openPrivateRequest(page);
  await expect(page.locator('.product-holder-live[role="alert"]')).toContainText(/indexer is temporarily unavailable/i);
  const retry = page.getByRole('button', { name: /check verification again/i });
  await expect(retry).toBeVisible();
  await activateWithKeyboard(retry);
  await expect(page.locator('.product-holder-live[role="alert"]')).toContainText(/indexer is temporarily unavailable/i);

  expect(completionAttempts >= 2, 'Keyboard retry did not call completion again.').toBe(true);
  expect(observation.count, 'Indexer recovery made an unexpected metadata request.').toBe(1);
  await expectSafeRenderedPage(page);
  runtime.assertClean();
});

test('mobile adverse state has no horizontal overflow', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'Pixel viewport coverage only.');
  const runtime = adverseRuntime(page);
  await mockRequest(page, 'revoked');

  await openPrivateRequest(page);

  await expect(page.getByRole('status')).toContainText(/revoked/i);
  await expectSafeRenderedPage(page);
  runtime.assertClean();
});
