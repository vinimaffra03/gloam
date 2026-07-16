import { expect, type Page } from '@playwright/test';
import { activateWithKeyboard } from './browser.js';
import { currentMessageIds, waitForMagicLink } from './mailpit.js';

export const operatorEmail = 'operator@gloam.local';

function emailField(page: Page) {
  return page.getByLabel(/email/i);
}

function magicLinkButton(page: Page) {
  return page.getByRole('button', { name: /magic link|sign in|continue/i });
}

export async function requestMagicLink(page: Page, email: string): Promise<ReadonlySet<string>> {
  const previousIds = await currentMessageIds();
  await page.goto('/login');
  await emailField(page).fill(email);
  await activateWithKeyboard(magicLinkButton(page));
  await expect(page.getByRole('status')).toHaveText(
    'If this email is invited, a secure sign-in link is on its way.',
  );
  return previousIds;
}

export async function loginAsOperator(page: Page): Promise<void> {
  const previousIds = await requestMagicLink(page, operatorEmail);
  const magicLink = await waitForMagicLink(operatorEmail, previousIds);
  const requestedOrigin = new URL(page.url()).origin;
  const configuredOrigin = new URL(process.env.GLOAM_E2E_WEB_URL ?? 'http://127.0.0.1:3113').origin;

  if (configuredOrigin === 'http://127.0.0.1:3113') {
    await page.goto(magicLink);
  } else {
    const verification = await page.request.get(magicLink, { maxRedirects: 0 });
    const location = verification.headers().location;
    if (!location) throw new Error('The local auth server did not return a magic-link redirect.');
    const callback = new URL(location, magicLink);
    callback.protocol = new URL(requestedOrigin).protocol;
    callback.host = new URL(requestedOrigin).host;
    await page.goto(callback.toString());
  }
  await page.waitForURL(/\/verifier(?:\/|$)/);
  await expect(page.getByRole('heading', { name: /verification requests|verifier/i }).first()).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await activateWithKeyboard(page.getByRole('button', { name: /sign out/i }));
  await page.waitForURL(/\/login(?:\?|$)/);
  await expect(emailField(page)).toBeVisible();
}
