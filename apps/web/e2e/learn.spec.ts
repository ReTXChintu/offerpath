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
  attempt?: { failedRuns: number; hints: number; solution: boolean };
}

function summary(progress: unknown[] = [], review: unknown[] = []) {
  const today = { date: '2026-12-24', minutes: 3, steps: 0, goalMet: false };
  return {
    goalMinutes: 20,
    today,
    streak: { current: 2, freeDaysLeft: 1, metToday: false },
    days: [today],
    progress,
    installed: null,
    review,
  };
}

async function fakeApi(page: Page, events: Event[]) {
  const passed: unknown[] = [];
  const review: unknown[] = [];
  await page.route('**/api/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/playgrounds/summary') return json(summary(passed, review));
    const event = /^\/playgrounds\/([^/]+)\/steps\/([^/]+)\/([^/]+)\/events$/.exec(path);
    if (event && route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as {
        type: string;
        contentHash: string;
        attempt?: Event['attempt'];
      };
      events.push({ path, type: body.type, attempt: body.attempt });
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
      // The API's rule (packages/playgrounds loop/review.ts): a pass after more than
      // two red runs, a hint or the solution puts the step in review for tomorrow.
      const a = body.attempt;
      if (body.type === 'PASS' && a && (a.failedRuns > 2 || a.hints > 0 || a.solution)) {
        review.push({
          pluginId: event[1],
          stepId: `${event[2]}/${event[3]}`,
          reason: a.solution ? 'SOLUTION' : a.failedRuns > 2 ? 'FAILED' : 'HINT',
          dueAt: '2026-12-25T18:00:00.000Z',
          repetitions: 0,
          intervalDays: 1,
          hasVariant: false,
        });
      }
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

test('fail twice, then pass: the step is due for review tomorrow', async ({ page }) => {
  const events: Event[] = [];
  await fakeApi(page, events);
  // Red runs are reported at most every 20 s, so the test moves the page's clock on.
  await page.clock.install({ time: new Date('2026-12-24T18:00:00') });

  await page.goto('/learn/graphql/basics/fragments');
  await expect(page.getByRole('heading', { name: 'Fragments' })).toBeVisible();
  const checks = page.getByRole('status', { name: 'Checks' });
  // The starter is checked by itself and is red: one red run.
  await expect(checks.locator('[data-ok="false"]').first()).toBeVisible();
  await expect.poll(() => events.filter((e) => e.type === 'CHECK').length).toBe(1);

  const editor = page.locator('.cm-content');
  const typeCode = async (code: string) => {
    await editor.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await page.keyboard.insertText(code);
  };

  // Two wrong tries of my own.
  for (const [i, wrong] of [
    'query { users { id } }',
    'query { users { id name } post(id: "1") { title } }',
  ].entries()) {
    await page.clock.fastForward(21_000);
    await typeCode(wrong);
    await page.clock.fastForward(1_000);
    await expect.poll(() => events.filter((e) => e.type === 'CHECK').length).toBe(i + 2);
    await expect(checks.locator('[data-ok="false"]').first()).toBeVisible();
  }

  // Then it passes, and the try is reported as hard.
  await typeCode(SOLUTION);
  await page.clock.fastForward(1_000);
  await expect(page.getByText('Step done.')).toBeVisible();
  await expect
    .poll(() => events.find((e) => e.type === 'PASS')?.attempt)
    .toEqual({ failedRuns: 3, hints: 0, solution: false });

  // The progress page lists it as a weak spot, due tomorrow.
  await page.goto('/learn/progress');
  const weak = page.getByRole('region', { name: 'Weak spots' });
  await expect(weak.getByRole('link', { name: 'GraphQL · Fragments' })).toBeVisible();
  await expect(weak).toContainText('failed the checks more than twice');
  await expect(weak).toContainText('tomorrow');
});

test('TypeScript is type-checked in the worker: type errors first, then all green', async ({
  page,
}) => {
  const events: Event[] = [];
  await fakeApi(page, events);

  await page.goto('/learn/typescript/basics/annotate-params');
  await expect(
    page.getByRole('heading', { name: 'Parameters need types (strict mode)' }),
  ).toBeVisible();

  // The starter has untyped parameters: the compiler's errors show, and checks are red.
  const checks = page.getByRole('status', { name: 'Checks' });
  await expect(checks.locator('[data-ok="false"]').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/implicitly has an 'any' type/).first()).toBeVisible();

  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(
    [
      "type Currency = 'EUR' | 'USD' | 'INR';",
      '',
      'function formatPrice(amount: number, currency: Currency, decimals = 2): string {',
      "  return amount.toFixed(decimals) + ' ' + currency;",
      '}',
      '',
    ].join('\n'),
  );

  await expect(checks.getByText('All checks pass.')).toBeVisible();
  await expect
    .poll(() => events.filter((e) => e.type === 'PASS').map((e) => e.path))
    .toEqual(['/playgrounds/typescript/steps/basics/annotate-params/events']);
});
