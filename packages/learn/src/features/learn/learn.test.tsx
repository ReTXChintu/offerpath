import { allPassed, loadPlugin, type CheckRun, type LearnSummary } from '@offerpath/playgrounds';
import type { PluginRunner } from '@offerpath/playgrounds/browser';
import { catalogue, loadBuiltInFiles } from '@offerpath/plugins';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';

import { LearnDepsProvider, type LearnDeps } from './deps';
import { hintText, solutionGate } from './help';
import { LearnHome } from './LearnHome';
import { LearnPluginPage } from './PluginPage';
import { LearnPathPage } from './PathPage';
import { LearnPluginsPage } from './PluginsPage';
import { LearnProgressPage } from './ProgressPage';
import { LearnStepPage } from './StepPage';

const files: Record<string, string> = {
  'plugin.json': JSON.stringify({
    id: 'sql',
    version: '1.0.0',
    format: 1,
    title: 'SQL (PostgreSQL)',
    summary: 'Queries.',
    topics: ['sql'],
    runtime: { kind: 'wasm-sql', seed: 'seed.sql' },
    offline: true,
  }),
  'seed.sql': 'SELECT 1;',
  'lessons/01-basics/lesson.md': [
    '---',
    'id: basics',
    'title: Basics',
    '---',
    '## step select-basics',
    'title: Select names',
    'kind: code',
    'lang: sql',
    'check: result',
    '',
    '### concept',
    'SELECT picks columns.',
    '### interview',
    'I name the columns I need.',
    '### task',
    'Select the names.',
    '### hints',
    '1. Name the column, then the table:',
    '   ```sql',
    '   SELECT name FROM t;',
    '   ```',
    '',
    '## step reading',
    'title: Read this',
    'kind: read',
    '',
    '### concept',
    'Just read.',
  ].join('\n'),
  'lessons/01-basics/steps/01-select-basics/starter.sql': 'SELECT 1;\n',
  'lessons/01-basics/steps/01-select-basics/solution.sql': 'SELECT name FROM t;\n',
};

/** A runner that passes when the code selects `name`. */
function fakeRunner(): PluginRunner & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    warm: () => undefined,
    dispose: () => undefined,
    async check(_step, code): Promise<CheckRun> {
      calls.push(code);
      const ok = code.includes('name');
      const checks = [
        ok
          ? { id: 'rows', label: 'Rows match', ok: true }
          : {
              id: 'columns',
              label: 'Columns are name',
              ok: false,
              expected: 'name',
              got: '?column?',
            },
      ];
      return { passed: allPassed(checks), checks, output: [], ms: 12 };
    },
  };
}

function summary(partial: Partial<LearnSummary> = {}): LearnSummary {
  const day = { date: '2026-12-24', minutes: 12, steps: 0, goalMet: false };
  return {
    goalMinutes: 20,
    today: day,
    streak: { current: 9, freeDaysLeft: 1, metToday: false },
    days: [day],
    progress: [],
    installed: null,
    review: [],
    ...partial,
  };
}

function routes(s = summary(), preps: unknown[] = []): RequestMock {
  const request: RequestMock = vi.fn();
  request.mockImplementation(
    async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path.startsWith('/playgrounds/summary')) return s;
      if (path === '/interview-preps') return { preps };
      if (path.includes('/events')) {
        const body = options?.body as { type: string; contentHash: string };
        return {
          progress: {
            pluginId: 'sql',
            stepId: 'basics/select-basics',
            status: body.type === 'PASS' ? 'PASSED' : 'STARTED',
            contentHash: body.contentHash,
            attempts: 0,
            hintsUsed: 0,
            solutionSeen: false,
            seconds: 0,
            firstPassedAt: null,
            lastAt: '2026-12-24T18:00:00.000Z',
          },
          today: { ...s.today, steps: body.type === 'PASS' ? 1 : 0 },
          streak: s.streak,
        };
      }
      throw new Error(`unrouted ${path}`);
    },
  );
  return request;
}

function withDeps(ui: React.ReactElement, runner = fakeRunner()) {
  const deps: Partial<LearnDeps> = {
    loadFiles: async () => files,
    createRunner: () => runner,
  };
  return <LearnDepsProvider deps={deps}>{ui}</LearnDepsProvider>;
}

describe('help follows the tutor policy', () => {
  it('removes code blocks from plugin hints (no code below SHOW_SOLUTION)', () => {
    const shown = hintText(['Try this:\n```sql\nSELECT name FROM t;\n```'], 0);
    expect(shown.redacted).toBe(true);
    expect(shown.text).not.toContain('SELECT name');
  });

  it('every built-in hint is shown without a code block', async () => {
    for (const entry of catalogue) {
      const plugin = loadPlugin((await loadBuiltInFiles(entry.manifest.id))!);
      for (const lesson of plugin.lessons) {
        for (const step of lesson.steps) {
          step.hints.forEach((_, i) => {
            expect(hintText(step.hints, i).text).not.toMatch(/```/);
          });
        }
      }
    }
    // Loads every plugin: 18 s on a busy laptop with 31 of them, and it grows with each lab.
  }, 60_000);

  it('gates the solution: a hint, ten minutes, a confirmation, or a pass', () => {
    const base = { passed: false, hintsOpened: 0, secondsOnStep: 30, confirmed: false };
    expect(solutionGate(base).allowed).toBe(false);
    expect(solutionGate({ ...base, hintsOpened: 1 }).allowed).toBe(true);
    expect(solutionGate({ ...base, secondsOnStep: 600 }).allowed).toBe(true);
    expect(solutionGate({ ...base, confirmed: true }).allowed).toBe(true);
    expect(solutionGate({ ...base, passed: true }).allowed).toBe(true);
  });
});

describe('LearnStepPage', () => {
  it('checks as you type, gates the solution, and saves the pass', async () => {
    const runner = fakeRunner();
    const { request } = renderLearn(
      withDeps(<LearnStepPage pluginId="sql" lessonId="basics" stepId="select-basics" />, runner),
      { request: routes() },
    );
    expect(await screen.findByRole('heading', { name: 'Select names' })).toBeInTheDocument();
    expect(screen.getByText('Say this in the interview')).toBeInTheDocument();

    // The starter runs by itself and fails with expected / got.
    expect(await screen.findByText('Columns are name')).toBeInTheDocument();
    expect(screen.getByText(/expected name, got \?column\?/)).toBeInTheDocument();

    // The solution is gated until a hint or a confirmation.
    fireEvent.click(screen.getByRole('button', { name: 'Solution' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try one smaller step first/);

    // The hint's code block is removed.
    fireEvent.click(screen.getByRole('button', { name: 'Show a hint' }));
    const hint = await screen.findByTestId('hint');
    expect(hint).toHaveTextContent('Name the column, then the table');
    expect(hint).not.toHaveTextContent('SELECT name FROM t');

    fireEvent.click(screen.getByRole('button', { name: 'Solution' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Put it in the editor' }));

    expect(await screen.findByText('Step done.')).toBeInTheDocument();
    await waitFor(() => {
      const types = request.mock.calls
        .filter(([path]) => String(path).includes('/events'))
        .map(([, options]) => (options as { body: { type: string } }).body.type);
      expect(types).toEqual(expect.arrayContaining(['START', 'HINT', 'SOLUTION', 'PASS']));
    });
    expect(
      request.mock.calls.some(([path]) =>
        String(path).startsWith('/playgrounds/sql/steps/basics/select-basics/events'),
      ),
    ).toBe(true);
    expect(runner.calls.at(-1)).toBe('SELECT name FROM t;\n');
  });

  it('opens a read step and moves on', async () => {
    const { navigator } = renderLearn(
      withDeps(<LearnStepPage pluginId="sql" lessonId="basics" stepId="reading" />),
      { request: routes() },
    );
    expect(await screen.findByRole('heading', { name: 'Read this' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(navigator.navigate.mock.calls).toEqual([['/learn/sql', undefined]]);
  });

  it('opens a predict step, and explains why once the right choice is picked', async () => {
    const predictFiles = {
      'plugin.json': files['plugin.json']!,
      'seed.sql': files['seed.sql']!,
      'lessons/01-basics/lesson.md': [
        '---',
        'id: basics',
        'title: Basics',
        '---',
        '## step guess',
        'title: Guess the output',
        'kind: predict',
        'answer: 1',
        '',
        '### task',
        'What does it print?',
        '### choices',
        '1. undefined',
        '2. A ReferenceError',
        '### why',
        'The variable is still in the temporal dead zone.',
      ].join('\n'),
    };
    const deps: Partial<LearnDeps> = {
      loadFiles: async () => predictFiles,
      createRunner: () => fakeRunner(),
    };
    renderLearn(
      <LearnDepsProvider deps={deps}>
        <LearnStepPage pluginId="sql" lessonId="basics" stepId="guess" />
      </LearnDepsProvider>,
      { request: routes() },
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'undefined' }));
    expect(screen.getByRole('status')).toHaveTextContent('Not quite.');
    expect(screen.queryByText(/temporal dead zone/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'A ReferenceError' }));
    expect(screen.getByRole('status')).toHaveTextContent('Right.');
    expect(screen.getByText(/temporal dead zone/)).toBeInTheDocument();
  });

  it('opens the first step not passed when the link names only the lesson', async () => {
    const { navigator } = renderLearn(
      withDeps(<LearnStepPage pluginId="sql" lessonId="basics" />),
      {
        request: routes(),
      },
    );
    await waitFor(() =>
      expect(navigator.navigate).toHaveBeenCalledWith('/learn/sql/basics/select-basics', {
        replace: true,
      }),
    );
  });

  it('says so when the lesson is missing', async () => {
    renderLearn(withDeps(<LearnStepPage pluginId="sql" lessonId="nope" />), {
      request: routes(),
    });
    expect(await screen.findByText("This lesson isn't here")).toBeInTheDocument();
  });
});

describe('LearnHome', () => {
  it('shows the goal, the streak, where to continue and the plugins', async () => {
    renderLearn(<LearnHome />, {
      request: routes(
        summary({
          progress: [
            {
              pluginId: 'sql',
              stepId: 'windows/ranking',
              status: 'STARTED',
              contentHash: 'x',
              attempts: 1,
              hintsUsed: 0,
              solutionSeen: false,
              seconds: 60,
              firstPassedAt: null,
              lastAt: '2026-12-24T17:00:00.000Z',
            },
          ],
        }),
      ),
    });
    expect(await screen.findByText('12 / 20 min')).toBeInTheDocument();
    expect(screen.getByText('9-day streak')).toBeInTheDocument();
    expect(screen.getByText('1 free day left this week')).toBeInTheDocument();
    expect(screen.getByText('SQL (PostgreSQL) · Window functions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /GraphQL/ })).toBeInTheDocument();
    expect(screen.getAllByText('Works offline').length).toBeGreaterThan(0);
  });
});

describe('LearnPluginPage', () => {
  it('lists the lessons with their steps', async () => {
    renderLearn(<LearnPluginPage pluginId="graphql" />, { request: routes() });
    expect(await screen.findByRole('heading', { name: 'GraphQL' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lesson 1: Basics' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fragments' })).toHaveAttribute(
      'href',
      '#/learn/graphql/basics/fragments',
    );
  });
});

vi.mock('./theme', () => ({ useLearnDark: () => undefined }));

// CodeMirror measures text; jsdom has no layout.
const emptyRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
Range.prototype.getClientRects ??= emptyRects as unknown as Range['getClientRects'];
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

describe('LearnPluginsPage', () => {
  it('installs and removes plugins, keeping the list manifest-driven', async () => {
    let installed: { pluginId: string; version: string; installedAt: string }[] | null = null;
    const request: RequestMock = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path.startsWith('/playgrounds/summary')) return summary({ installed });
      const m = /^\/playgrounds\/installed\/(.+)$/.exec(path);
      if (m) {
        const all = ['sql', 'graphql'];
        const current = installed ? installed.map((p) => p.pluginId) : all;
        const next =
          options?.method === 'DELETE' ? current.filter((id) => id !== m[1]) : [...current, m[1]!];
        installed = next.map((pluginId) => ({
          pluginId,
          version: '1.0.0',
          installedAt: '2026-12-24T00:00:00.000Z',
        }));
        return installed;
      }
      throw new Error(`unrouted ${path}`);
    });
    renderLearn(<LearnPluginsPage />, { request });

    expect(await screen.findByRole('heading', { name: 'Plugins', level: 1 })).toBeInTheDocument();
    const graphql = screen.getByRole('article', { name: 'GraphQL' });
    expect(within(graphql).getByText('Works offline')).toBeInTheDocument();
    expect(within(graphql).getByText('✓ Installed')).toBeInTheDocument();

    fireEvent.click(within(graphql).getByRole('button', { name: 'Remove GraphQL' }));
    expect(
      await within(graphql).findByRole('button', { name: 'Install GraphQL' }),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/playgrounds/installed/graphql', { method: 'DELETE' });

    // The details panel and the Installed filter.
    fireEvent.click(within(graphql).getByRole('button', { name: 'Details' }));
    const details = screen.getByRole('complementary', { name: 'Plugin details' });
    expect(within(details).getByText('In the app, offline')).toBeInTheDocument();
    expect(within(details).getByText(/keeps your progress/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Installed' }));
    expect(screen.queryByRole('article', { name: 'GraphQL' })).not.toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'SQL (PostgreSQL)' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.click(
      within(screen.getByRole('article', { name: 'GraphQL' })).getByRole('button', {
        name: 'Install GraphQL',
      }),
    );
    expect(
      await within(screen.getByRole('article', { name: 'GraphQL' })).findByText('✓ Installed'),
    ).toBeInTheDocument();
  });
});

const passedStep = (stepId: string, extra: Record<string, unknown> = {}) => ({
  pluginId: 'sql',
  stepId,
  status: 'PASSED' as const,
  contentHash: 'x',
  attempts: 0,
  hintsUsed: 0,
  solutionSeen: false,
  seconds: 120,
  firstPassedAt: '2026-12-23T18:00:00.000Z',
  lastAt: '2026-12-23T18:00:00.000Z',
  ...extra,
});

describe('a step due for review', () => {
  it('starts again from the starter and reports how the try went', async () => {
    const runner = fakeRunner();
    const { request } = renderLearn(
      withDeps(<LearnStepPage pluginId="sql" lessonId="basics" stepId="select-basics" />, runner),
      {
        request: routes(
          summary({
            progress: [passedStep('basics/select-basics', { hintsUsed: 1 })],
            review: [
              {
                pluginId: 'sql',
                stepId: 'basics/select-basics',
                reason: 'HINT',
                dueAt: '2026-01-01T00:00:00.000Z',
                repetitions: 1,
                intervalDays: 1,
                hasVariant: false,
              },
            ],
          }),
        ),
      },
    );
    expect(await screen.findByText(/You found this step hard before/)).toBeInTheDocument();
    expect(await screen.findByText('Columns are name')).toBeInTheDocument();
    expect(runner.calls[0]).toBe('SELECT 1;\n');
    fireEvent.click(screen.getByRole('button', { name: '1 · Hint' }));
    fireEvent.click(screen.getByRole('button', { name: 'Solution' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Put it in the editor' }));
    await waitFor(() => {
      const pass = request.mock.calls.find(
        ([path, o]) =>
          String(path).includes('/events') &&
          (o as { body: { type: string } }).body.type === 'PASS',
      );
      expect((pass?.[1] as { body: unknown } | undefined)?.body).toMatchObject({
        attempt: { hints: 1, solution: true },
      });
    });
  });
});

describe('LearnPathPage', () => {
  it('builds the path from picked skills, and shows every plugin by plugin', async () => {
    window.localStorage.setItem(
      'offerpath.learn.goalSkills',
      JSON.stringify(['window functions', 'Terraform']),
    );
    renderLearn(<LearnPathPage />, {
      request: routes(summary({ progress: [passedStep('windows/window-basics')] })),
    });
    const core = await screen.findByRole('region', { name: 'Core for this job' });
    await waitFor(() => expect(core).toHaveTextContent('step 2 of 6'));
    expect(within(core).getByText('SQL (PostgreSQL) · Window functions')).toBeInTheDocument();
    expect(screen.getByText(/No plugin covers Terraform yet/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'By plugin' }));
    expect(screen.getByRole('region', { name: 'GraphQL' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'SQL (PostgreSQL)' })).toHaveTextContent(
      '0 of 13 lessons',
    );
  });

  it('follows the next interview when there is one', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    renderLearn(<LearnPathPage />, {
      request: routes(summary(), [
        {
          id: 'p1',
          company: 'Gravity',
          role: 'Engineer',
          scheduledAt: tomorrow,
          technologies: ['PostgreSQL', 'GraphQL', 'Terraform'],
          lessons: [],
        },
      ]),
    });
    expect(
      await screen.findByRole('button', { name: /By goal: Gravity interview/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Skills from the job: PostgreSQL, GraphQL, Terraform/),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Core for this job' })).toBeInTheDocument();
    expect(screen.getByText(/No plugin covers Terraform yet/)).toBeInTheDocument();
  });
});

describe('LearnProgressPage', () => {
  it('shows totals, readiness, weak spots, the calendar and the plugins', async () => {
    window.localStorage.setItem('offerpath.learn.goalSkills', JSON.stringify(['GraphQL']));
    const days = Array.from({ length: 35 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 10, 20 + i)).toISOString().slice(0, 10),
      minutes: i % 2 ? 25 : 0,
      steps: 0,
      goalMet: i % 2 === 1,
    }));
    renderLearn(<LearnProgressPage />, {
      request: routes(
        summary({
          today: days[34]!,
          days,
          progress: [
            passedStep('basics/select-basics'),
            passedStep('basics/null-logic', { hintsUsed: 2 }),
          ],
          review: [
            {
              pluginId: 'sql',
              stepId: 'basics/null-logic',
              reason: 'HINT',
              dueAt: '2027-01-30T00:00:00.000Z',
              repetitions: 1,
              intervalDays: 6,
              hasVariant: false,
            },
          ],
        }),
      ),
    });
    const totals = await screen.findByRole('region', { name: 'Totals' });
    await waitFor(() => expect(totals).toHaveTextContent('2steps done'));
    expect(totals).toHaveTextContent('50%checks passed on the first try');
    expect(screen.getByLabelText('GraphQL: 0%')).toBeInTheDocument();
    expect(screen.getByText('opened a hint')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /17 days with the goal met/ })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('2 / 48')).toBeInTheDocument();
  });
});

describe('Node plugins (REST, Testing, ORM)', () => {
  const nodeSummary = () => summary({ installed: null });

  it('shows them in the library with the Desktop helper badge and real pack sizes; on the web, for reading', async () => {
    const request: RequestMock = vi.fn(async (path: string) => {
      if (path.startsWith('/playgrounds/summary')) return nodeSummary();
      throw new Error(`unrouted ${path}`);
    });
    renderLearn(<LearnPluginsPage />, { request });
    const rest = await screen.findByRole('article', { name: 'REST APIs with Express' });
    expect(within(rest).getByText('Desktop helper')).toBeInTheDocument();
    expect(within(rest).getByTestId('pack-size')).toHaveTextContent(
      /Download [\d.]+ MB · [\d.]+ MB on disk/,
    );
    expect(within(rest).getByText(/Runs code in the desktop app/)).toBeInTheDocument();
    // Not installed for a new user: Node plugins are chosen.
    expect(
      within(rest).getByRole('button', { name: 'Install REST APIs with Express' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'SQL (PostgreSQL)' })).getByText('✓ Installed'),
    ).toBeInTheDocument();
  });

  it('installs one on the desktop: files and dependency pack, then the account', async () => {
    let installed: { pluginId: string; version: string; installedAt: string }[] | null = null;
    const request: RequestMock = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path.startsWith('/playgrounds/summary')) return summary({ installed });
      if (path === '/playgrounds/installed/rest' && options?.method === 'POST') {
        installed = ['sql', 'graphql', 'rest'].map((pluginId) => ({
          pluginId,
          version: '1.0.0',
          installedAt: '2026-12-24T00:00:00.000Z',
        }));
        return installed;
      }
      throw new Error(`unrouted ${path}`);
    });
    const local: { pluginId: string; version: string }[] = [];
    const host = {
      status: vi.fn(async () => ({
        platform: 'win32-x64',
        supported: true,
        nodeInstalled: false,
        nodeVersion: '22.24.0',
        nodeDownloadSize: 35_732_120,
        running: null,
        plugins: local.map((p) => ({
          ...p,
          deps: '1.0.0',
          packSha256: 'x',
          installedSize: 1,
          installedAt: 1,
        })),
      })),
      install: vi.fn(
        async (input: { pluginId: string; version: string }, onProgress?: (p: never) => void) => {
          onProgress?.({ stage: 'download', done: 1, total: 2 } as never);
          local.push({ pluginId: input.pluginId, version: input.version });
          return { ...input, deps: '1.0.0', packSha256: 'x', installedSize: 1, installedAt: 1 };
        },
      ),
      remove: vi.fn(async () => undefined),
      run: vi.fn(),
      stopHelper: vi.fn(),
    };
    renderLearn(<LearnPluginsPage />, { request, surface: 'desktop', playgrounds: host as never });
    const rest = await screen.findByRole('article', { name: 'REST APIs with Express' });
    await waitFor(() =>
      expect(within(rest).getByTestId('pack-size')).toHaveTextContent(/plus Node once, 36 MB/),
    );
    fireEvent.click(within(rest).getByRole('button', { name: 'Install REST APIs with Express' }));
    expect(await within(rest).findByText('✓ Installed')).toBeInTheDocument();
    const [input] = host.install.mock.calls[0]! as unknown as [
      { pluginId: string; files: Record<string, string>; pack: { file: string; sha256: string } },
    ];
    expect(input.pluginId).toBe('rest');
    expect(input.files['plugin.json']).toContain('"kind": "node"');
    expect(input.pack.file).toMatch(/^rest-deps-.+-win32-x64\.tar\.gz$/);
    expect(input.pack.sha256).toHaveLength(64);
    expect(request).toHaveBeenCalledWith('/playgrounds/installed/rest', { method: 'POST' });
  });

  /** A desktop whose installs do what `install` says; `local` is what is on it. */
  const desktop = (install: () => Promise<void>) => {
    const local: string[] = [];
    let installed: { pluginId: string; version: string; installedAt: string }[] | null = null;
    const request: RequestMock = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path.startsWith('/playgrounds/summary')) return summary({ installed });
      if (path === '/playgrounds/installed/rest' && options?.method === 'POST') {
        installed = [{ pluginId: 'rest', version: '1.0.0', installedAt: '2026-12-29T00:00:00Z' }];
        return installed;
      }
      throw new Error(`unrouted ${path}`);
    });
    const host = {
      status: vi.fn(async () => ({
        platform: 'win32-x64',
        supported: true,
        nodeInstalled: true,
        nodeVersion: '22.24.0',
        nodeDownloadSize: 1,
        running: null,
        plugins: local.map((pluginId) => ({ pluginId, version: '1.0.0' })),
      })),
      install: vi.fn(async (input: { pluginId: string }) => {
        await install();
        local.push(input.pluginId);
      }),
      remove: vi.fn(),
      run: vi.fn(),
      stopHelper: vi.fn(),
    };
    return { request, host };
  };

  it("a plugin's own page downloads its packages too, and does not only mark it installed", async () => {
    const { request, host } = desktop(async () => undefined);
    renderLearn(<LearnPluginPage pluginId="rest" />, {
      request,
      surface: 'desktop',
      playgrounds: host as never,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install REST APIs with Express' }));
    await screen.findByRole('button', { name: /^Start:/ });
    expect(host.install).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/playgrounds/installed/rest', { method: 'POST' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Install on this computer' })).toBeNull(),
    );
  });

  it('a failed install says why, is not marked installed, and can be tried again', async () => {
    let online = false;
    const why = 'Download failed: the connection to nodejs.org keeps dropping.';
    const { request, host } = desktop(async () => {
      if (!online) throw new Error(why);
    });
    renderLearn(<LearnPluginsPage />, { request, surface: 'desktop', playgrounds: host as never });
    const rest = await screen.findByRole('article', { name: 'REST APIs with Express' });
    const button = () =>
      within(rest).getByRole('button', { name: 'Install REST APIs with Express' });
    fireEvent.click(button());
    expect(await within(rest).findByRole('alert')).toHaveTextContent(why);
    expect(request).not.toHaveBeenCalledWith('/playgrounds/installed/rest', { method: 'POST' });
    online = true;
    fireEvent.click(button());
    expect(await within(rest).findByText('✓ Installed')).toBeInTheDocument();
    expect(within(rest).queryByRole('alert')).toBeNull();
  });

  it('on the web, a Node step can be read but says to open the desktop app to run code', async () => {
    const restFiles = (await loadBuiltInFiles('rest'))!;
    const rest = loadPlugin(restFiles);
    const lesson = rest.lessons.find((l) => l.steps.some((s) => s.kind === 'code'))!;
    const step = lesson.steps.find((s) => s.kind === 'code')!;
    const deps: Partial<LearnDeps> = { loadFiles: async () => restFiles };
    renderLearn(
      <LearnDepsProvider deps={deps}>
        <LearnStepPage pluginId="rest" lessonId={lesson.id} stepId={step.id} />
      </LearnDepsProvider>,
      {
        request: vi.fn(async (path: string) => {
          if (path.startsWith('/playgrounds/summary')) return summary();
          if (path.includes('/events'))
            return { progress: {}, today: summary().today, streak: summary().streak };
          throw new Error(`unrouted ${path}`);
        }),
      },
    );
    expect(await screen.findByText('Open in the desktop app to run code')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: step.title, level: 1 })).toBeInTheDocument();
  });
});
