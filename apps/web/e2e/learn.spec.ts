import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Learn, end to end: open a lesson, type the solution, every check turns
 * green, and the pass is saved. The checks run in the page's own runner
 * (QuickJS in a worker for GraphQL); only the API is faked.
 */

const SOLUTION = `query {
  users {
    ...UserCard
  }
  post(id: "1") {
    title
    author {
      ...UserCard
    }
  }
}

fragment UserCard on User {
  id
  name
  email
}
`;

interface Event {
  path: string;
  type: string;
}

function summary(progress: unknown[] = []) {
  const today = { date: '2026-12-24', minutes: 3, steps: 0, goalMet: false };
  return {
    goalMinutes: 20,
    today,
    streak: { current: 2, freeDaysLeft: 1, metToday: false },
    days: [today],
    progress,
    installed: null,
    review: [],
  };
}

async function fakeApi(page: Page, events: Event[]) {
  const passed: unknown[] = [];
  await page.route('**/api/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/playgrounds/summary') return json(summary(passed));
    const event = /^\/playgrounds\/([^/]+)\/steps\/([^/]+)\/([^/]+)\/events$/.exec(path);
    if (event && route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as { type: string; contentHash: string };
      events.push({ path, type: body.type });
      const progress = {
        pluginId: event[1],
        stepId: `${event[2]}/${event[3]}`,
        status: body.type === 'PASS' ? 'PASSED' : 'STARTED',
        contentHash: body.contentHash,
        attempts: 0,
        hintsUsed: 0,
        solutionSeen: false,
        seconds: 30,
        firstPassedAt: body.type === 'PASS' ? '2026-12-24T18:00:00.000Z' : null,
        lastAt: '2026-12-24T18:00:00.000Z',
      };
      if (body.type === 'PASS') passed.push(progress);
      return json({
        progress,
        today: { date: '2026-12-24', minutes: 4, steps: passed.length, goalMet: false },
        streak: { current: 2, freeDaysLeft: 1, metToday: false },
      });
    }
    // Everything else the shell asks for: an empty answer.
    return json({ type: 'urn:offerpath:error:not-found', title: 'Not found', status: 404 }, 404);
  });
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

test('open a lesson, type the solution, all checks green, progress saved', async ({ page }) => {
  const events: Event[] = [];
  await fakeApi(page, events);

  await page.goto('/learn');
  await expect(page.getByRole('heading', { name: 'Learn', level: 1 })).toBeVisible();
  // Learn is dark by default.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('button', { name: /GraphQL/ }).click();
  await page.getByRole('link', { name: 'Fragments' }).click();
  await expect(page.getByRole('heading', { name: 'Fragments' })).toBeVisible();

  // The starter runs by itself and fails.
  const checks = page.getByRole('status', { name: 'Checks' });
  await expect(checks.locator('[data-ok="false"]').first()).toBeVisible();

  // Type the solution over the starter.
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(SOLUTION);

  await expect(checks.getByText('All checks pass.')).toBeVisible();
  await expect(checks.locator('[data-ok="false"]')).toHaveCount(0);
  await expect(page.getByText('Step done.')).toBeVisible();

  // The pass was saved for this step.
  await expect
    .poll(() => events.filter((e) => e.type === 'PASS').map((e) => e.path))
    .toEqual(['/playgrounds/graphql/steps/basics/fragments/events']);

  // Learn's home counts it.
  await page.getByRole('link', { name: 'Learn', exact: true }).first().click();
  await expect(page.getByRole('button', { name: /GraphQL/ })).toContainText('1 of 31 steps');
});

test('SQL runs on real PostgreSQL in the page (PGlite in a worker)', async ({ page }) => {
  const events: Event[] = [];
  await fakeApi(page, events);

  await page.goto('/learn/sql/basics/select-basics');
  await expect(page.getByRole('heading', { name: 'SELECT, WHERE, ORDER BY, LIMIT' })).toBeVisible();

  // The first open builds the sample database; then the starter is checked and fails.
  const checks = page.getByRole('status', { name: 'Checks' });
  await expect(checks.locator('[data-ok="false"]').first()).toBeVisible({ timeout: 90_000 });

  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(
    'SELECT name, price\nFROM products\nWHERE category_id = 2\nORDER BY price DESC, name\nLIMIT 5;\n',
  );

  await expect(checks.getByText('All checks pass.')).toBeVisible();
  await expect(page.getByRole('table').first()).toContainText('price');
  await expect
    .poll(() => events.filter((e) => e.type === 'PASS').map((e) => e.path))
    .toEqual(['/playgrounds/sql/steps/basics/select-basics/events']);
});
