import { expect, type Locator, type Page } from '@playwright/test';

const observedOrigins = new Set([
  new URL(process.env.GLOAM_E2E_WEB_URL ?? 'http://127.0.0.1:3113').origin,
  new URL(process.env.GLOAM_E2E_API_URL ?? 'http://127.0.0.1:3001').origin,
  new URL(process.env.GLOAM_E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321').origin,
]);

export interface RuntimeObserver {
  assertClean(): void;
}

interface RuntimeObserverOptions {
  allowedConsoleErrors?: readonly RegExp[];
}

export function observeRuntime(
  page: Page,
  options: RuntimeObserverOptions = {},
): RuntimeObserver {
  const errors: string[] = [];

  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      !options.allowedConsoleErrors?.some((pattern) => pattern.test(message.text()))
    ) {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    if (request.failure()?.errorText === 'net::ERR_ABORTED') return;
    let origin: string;
    try {
      origin = new URL(request.url()).origin;
    } catch {
      return;
    }
    if (observedOrigins.has(origin)) {
      errors.push(
        `requestfailed: ${request.method()} ${request.url()} (${request.failure()?.errorText ?? 'unknown'})`,
      );
    }
  });

  return {
    assertClean(): void {
      expect(errors, errors.join('\n')).toEqual([]);
    },
  };
}

export async function expectHealthyPage(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toHaveText(/^\s*$/);
  await expect(
    page.locator(
      '[data-nextjs-dialog-overlay], [data-nextjs-dialog], #webpack-dev-server-client-overlay',
    ),
  ).toHaveCount(0);

  const overflow = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(overflow.document, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport + 1);
  expect(overflow.body, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport + 1);
}

export async function activateWithKeyboard(locator: Locator): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  const page = locator.page();
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await locator.evaluate((element) => document.activeElement === element)) break;
    await page.keyboard.press('Tab');
  }
  await expect(locator).toBeFocused();
  await locator.press('Enter');
}
