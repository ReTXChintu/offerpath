import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Learn's page plugins (HTML, CSS), end to end in the built web app: the live
 * preview beside the editor, checks that read the rendered page at a phone's,
 * a tablet's and a laptop's width, and the safety rule: the learner's page
 * runs no script and requests nothing. Only the API is faked.
 */

const plugin = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../plugins/${path}`, import.meta.url)), 'utf8');

const PREVIEW = 'iframe[title="Live preview of your page"]';

async function fakeApi(page: Page, passes: string[]) {
  const today = { date: '2026-12-30', minutes: 3, steps: 0, goalMet: false };
  const streak = { current: 2, freeDaysLeft: 1, metToday: false };
  await page.route('**/api/v1/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1/, '');
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/playgrounds/summary') {
      return json({
        goalMinutes: 20,
        today,
        streak,
        days: [today],
        progress: [],
        installed: null,
        review: [],
      });
    }
    if (/\/events$/.test(path) && route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as { type: string };
      if (body.type === 'PASS') passes.push(path);
      return json({ progress: {}, today, streak });
    }
    return json({ type: 'urn:offerpath:error:not-found', title: 'Not found', status: 404 }, 404);
  });
}

/** Every request the page makes that is not the app itself or its (faked) API. */
function watchRequests(page: Page, baseURL: string): string[] {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith(baseURL) || /^(data|blob):/.test(url) || url.includes('/api/v1/')) return;
    outside.push(url);
  });
  return outside;
}

async function typeOver(page: Page, text: string) {
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(text);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'offerpath.session',
      JSON.stringify({
        email: 'me@example.com',
        userId: 'u1',
        accessToken: 'test-access',
        refreshToken: 'test-refresh',
      }),
    );
  });
});

test('an HTML step: the page is previewed live and checked as rendered', async ({
  page,
  baseURL,
}) => {
  const passes: string[] = [];
  await fakeApi(page, passes);
  const outside = watchRequests(page, baseURL!);

  await page.goto('/learn/html/forms/labels');
  await expect(page.getByRole('heading', { name: 'Every field has a label' })).toBeVisible();

  // The preview is a sandboxed frame: same origin and forms, no scripts, popups or navigation.
  const frame = page.locator(PREVIEW);
  await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin allow-forms');
  const preview = page.frameLocator(PREVIEW);
  await expect(preview.getByRole('heading', { name: 'Create your account' })).toBeVisible();

  // The starter fails: the checks read accessible names from the rendered page.
  const checks = page.getByRole('status', { name: 'Checks' });
  await expect(checks.getByText('It has no name at all')).not.toHaveCount(0);

  await typeOver(page, plugin('html/lessons/05-forms/steps/01-labels/solution.html'));
  await expect(checks.getByText('All checks pass.')).toBeVisible();
  await expect(checks.locator('[data-ok="false"]')).toHaveCount(0);
  await expect(page.getByText('Step done.')).toBeVisible();
  await expect.poll(() => passes).toEqual(['/playgrounds/html/steps/forms/labels/events']);

  // The preview followed the editor: the label now works in the real page.
  await expect(preview.getByLabel('Full name')).toBeVisible();
  // Pressing the page's submit button sends nothing and the frame stays where it is.
  await preview.getByRole('button', { name: 'Sign up' }).click();
  await expect(preview.getByLabel('Full name')).toBeVisible();

  // The learner's page ran no script and asked for nothing, and no check frame is left behind.
  expect(outside).toEqual([]);
  await expect(page.locator('iframe')).toHaveCount(1);
});

test('a CSS step: the layout is measured at three widths, and the preview switches between them', async ({
  page,
  baseURL,
}) => {
  const passes: string[] = [];
  await fakeApi(page, passes);
  const outside = watchRequests(page, baseURL!);

  await page.goto('/learn/css/grid/auto-fit');
  await expect(
    page.getByRole('heading', { name: 'Responsive cards without media queries' }),
  ).toBeVisible();

  // The HTML the CSS styles is a tab to read; the CSS is the tab to edit.
  const tabs = page.getByRole('tablist', { name: 'Files of this step' });
  await expect(tabs.getByRole('tab', { name: 'styles.css' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(tabs.getByRole('tab', { name: /index\.html/ })).toBeVisible();

  // The starter has two columns on a tablet where three fit.
  const checks = page.getByRole('status', { name: 'Checks' });
  await expect(checks.getByText('3 columns at 768 px')).toBeVisible();
  await expect(checks.locator('[data-ok="false"]').first()).toBeVisible();

  await typeOver(page, plugin('css/lessons/07-grid/steps/03-auto-fit/solution.css'));
  await expect(checks.getByText('All checks pass.')).toBeVisible();
  await expect(checks.locator('[data-ok="false"]')).toHaveCount(0);
  await expect.poll(() => passes).toEqual(['/playgrounds/css/steps/grid/auto-fit/events']);

  // The preview's frame has the device's real width, so the page's own layout answers to it.
  const widths = page.getByRole('radiogroup', { name: 'Preview width' });
  const cards = page.frameLocator(PREVIEW).locator('.card');
  const columns = async () =>
    new Set(await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left)))
      .size;
  await widths.getByRole('radio', { name: 'Phone' }).click();
  await expect(page.locator(PREVIEW)).toHaveCSS('width', '375px');
  await expect.poll(columns).toBe(1);
  await widths.getByRole('radio', { name: 'Desktop' }).click();
  await expect(page.locator(PREVIEW)).toHaveCSS('width', '1280px');
  await expect.poll(columns).toBe(5);

  expect(outside).toEqual([]);
});

test('a Tailwind step: compiled in the app, offline, and checked on the rendered page', async ({
  page,
  baseURL,
}) => {
  const passes: string[] = [];
  await fakeApi(page, passes);
  const outside = watchRequests(page, baseURL!);

  await page.goto('/learn/tailwind/responsive/columns');
  await expect(page.getByRole('heading', { name: 'One, two, three columns' })).toBeVisible();

  // The compiler runs in its own worker; the preview shows what it made.
  const cards = page.frameLocator(PREVIEW).locator('#grid > article');
  const columns = async () =>
    new Set(await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left)))
      .size;
  await expect.poll(columns).toBe(3);
  const checks = page.getByRole('status', { name: 'Checks' });
  await expect(checks.getByText('1 column at 375 px')).toBeVisible();
  await expect(checks.locator('[data-ok="false"]').first()).toBeVisible();

  await typeOver(page, plugin('tailwind/lessons/04-responsive/steps/02-columns/solution.html'));
  await expect(checks.getByText('All checks pass.')).toBeVisible();
  await expect(checks.locator('[data-ok="false"]')).toHaveCount(0);
  await expect
    .poll(() => passes)
    .toEqual(['/playgrounds/tailwind/steps/responsive/columns/events']);
  await expect.poll(columns).toBe(1);
  await page.getByText('The CSS Tailwind made from your classes').click();
  await expect(page.getByLabel('Generated CSS')).toContainText('width >= 48rem');

  // dark: follows the switch above the preview, not the computer (Playwright's is light).
  await typeOver(page, '<p id="p" class="p-1 dark:p-3">Hello</p>');
  const hello = page.frameLocator(PREVIEW).locator('#p');
  await expect(hello).toHaveCSS('padding-left', '12px');
  await page.getByRole('button', { name: /Switch to light/ }).click();
  await expect(hello).toHaveCSS('padding-left', '4px');

  // A class that doesn't exist is named; Tailwind itself would say nothing.
  await typeOver(page, '<p class="p-4 text-gren-500">Hello</p>');
  await expect(page.getByText('No CSS for: text-gren-500')).toBeVisible();

  expect(outside).toEqual([]);
  await expect(page.locator('iframe')).toHaveCount(1);
});
