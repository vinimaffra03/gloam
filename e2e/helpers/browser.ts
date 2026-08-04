import { expect, type Locator, type Page } from '@playwright/test';
import { redactSensitiveText } from './privacy.js';

const supabaseOrigin = new URL(
  process.env.GLOAM_E2E_SUPABASE_URL ?? 'http://127.0.0.1:44321',
).origin;

const observedOrigins = new Set([
  new URL(process.env.GLOAM_E2E_WEB_URL ?? 'http://127.0.0.1:3113').origin,
  new URL(process.env.GLOAM_E2E_API_URL ?? 'http://127.0.0.1:3001').origin,
  supabaseOrigin,
]);

export interface RuntimeObserver {
  assertClean(): void;
}

interface RuntimeObserverOptions {
  allowedConsoleErrors?: readonly RegExp[];
  allowedHttpErrors?: readonly RegExp[];
  strictOrigins?: boolean;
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
      errors.push(redactSensitiveText(`console: ${message.text()}`));
    }
  });
  page.on('pageerror', (error) => errors.push(redactSensitiveText(`pageerror: ${error.message}`)));
  page.on('request', (request) => {
    const url = new URL(request.url());
    const isSupabaseOtpVerification =
      url.origin === supabaseOrigin && url.pathname === '/auth/v1/verify';
    if (url.searchParams.has('token') && !isSupabaseOtpVerification) {
      errors.push(`privacy: ${request.method()} request placed the holder token in a query string`);
    }
    if (
      options.strictOrigins &&
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !observedOrigins.has(url.origin)
    ) {
      errors.push(`unexpected-origin: ${request.method()} ${url.origin}${url.pathname}`);
    }
  });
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
        `requestfailed: ${request.method()} ${origin}${new URL(request.url()).pathname} (${redactSensitiveText(request.failure()?.errorText ?? 'unknown')})`,
      );
    }
  });
  page.on('response', (response) => {
    if (response.status() < 500) return;
    const url = new URL(response.url());
    if (observedOrigins.has(url.origin)) {
      const failure = `http-${response.status()}: ${response.request().method()} ${url.origin}${url.pathname}`;
      if (!options.allowedHttpErrors?.some((pattern) => pattern.test(failure))) {
        errors.push(failure);
      }
    }
  });

  return {
    assertClean(): void {
      expect(errors, errors.join('\n')).toEqual([]);
    },
  };
}

export async function expectAccessibleBasics(page: Page): Promise<void> {
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

  const issues = await page.evaluate(() => {
    const duplicateIds = [...document.querySelectorAll<HTMLElement>('[id]')]
      .map((element) => element.id)
      .filter((id, index, ids) => id !== '' && ids.indexOf(id) !== index);
    const unnamedButtons = [...document.querySelectorAll<HTMLButtonElement>('button')]
      .filter((button) => button.offsetParent !== null)
      .filter((button) => !(button.getAttribute('aria-label') ?? button.textContent ?? '').trim())
      .length;
    const imagesWithoutAlt = [...document.querySelectorAll<HTMLImageElement>('img')]
      .filter((image) => !image.hasAttribute('alt'))
      .length;

    return { duplicateIds: [...new Set(duplicateIds)], unnamedButtons, imagesWithoutAlt };
  });

  expect(issues, JSON.stringify(issues)).toEqual({
    duplicateIds: [],
    unnamedButtons: 0,
    imagesWithoutAlt: 0,
  });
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
