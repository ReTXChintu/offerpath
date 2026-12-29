import { expect, test } from '@playwright/test';

/**
 * The app frame is exactly one window tall and only its content scrolls. A
 * second scrollbar on the window itself scrolls to a blank screen: hidden
 * labels (.sr-only) and Radix's hidden inputs are absolutely positioned, and
 * escape a scroll box that isn't positioned.
 */
test('only the content scrolls, never the window', async ({ page }) => {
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
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ title: 'Not found', status: 404 }),
    }),
  );
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/learn');
  await expect(page.getByRole('heading', { name: 'Learn', level: 1 })).toBeVisible();

  // A label for screen readers at the end of a long page.
  await page.locator('.app-content-inner').evaluate((content) => {
    const end = document.createElement('div');
    end.style.paddingTop = '2000px';
    end.innerHTML = '<span class="sr-only">(done)</span>';
    content.append(end);
  });

  const sizes = await page.evaluate(() => {
    const content = document.querySelector('.app-content')!;
    window.scrollTo(0, 5000);
    return {
      window: document.documentElement.scrollHeight - window.innerHeight,
      scrolled: window.scrollY,
      content: content.scrollHeight - content.clientHeight,
    };
  });
  expect(sizes.content).toBeGreaterThan(1000);
  expect(sizes).toMatchObject({ window: 0, scrolled: 0 });
});
