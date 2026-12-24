import { EditorView } from '@codemirror/view';
import { allPassed, type CheckRun, type LearnSummary, type Step } from '@offerpath/playgrounds';
import type { PluginRunner } from '@offerpath/playgrounds/browser';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { problem, renderLearn, type RequestMock } from '../../__tests__/harness';

import { explainQuestion } from './ai';
import { LearnDepsProvider, type LearnDeps } from './deps';
import { nextAiRung, solutionGate } from './help';
import { LearnStepPage } from './StepPage';

// The live checks run ~0.7 s after typing stops, then the runner: give a busy CI machine time.
const CHECK_WAIT = { timeout: 10_000 };

/** Offerpath AI on a lesson step (plan section 5), over a fake API and runner. */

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
  'lessons/05-windows/lesson.md': [
    '---',
    'id: windows',
    'title: Window functions',
    '---',
    '## interview',
    'A window function computes over related rows without folding them.',
    '',
    '## step latest',
    'title: Latest order per customer',
    'kind: code',
    'lang: sql',
    'check: result',
    '',
    '### concept',
    'ROW_NUMBER numbers rows inside each group.',
    '### interview',
    'For top N per group I use ROW_NUMBER over a partition.',
    '### task',
    "Show each customer's latest order.",
    '### hints',
    '1. Number the orders per customer, newest first.',
    '',
    '## step say-why',
    'title: Why not GROUP BY',
    'kind: explain',
    'prompt: Why is a window function not the same as GROUP BY?',
    'keyPoints: [keeps every row, computes over related rows]',
  ].join('\n'),
  'lessons/05-windows/steps/01-latest/starter.sql': 'SELECT 1;\n',
  'lessons/05-windows/steps/01-latest/solution.sql': 'SELECT name FROM t;\n',
  'lessons/05-windows/steps/01-latest/variants/01-biggest/variant.md':
    "Show each customer's biggest order.",
  'lessons/05-windows/steps/01-latest/variants/01-biggest/starter.sql': 'SELECT 2;\n',
  'lessons/05-windows/steps/01-latest/variants/01-biggest/solution.sql':
    'SELECT name, total FROM t;\n',
};

const checkedSteps: Step[] = [];

function fakeRunner(): PluginRunner {
  return {
    warm: () => undefined,
    dispose: () => undefined,
    async check(step, code): Promise<CheckRun> {
      checkedSteps.push(step);
      const ok = code.includes('name');
      const checks = [
        ok
          ? { id: 'rows', label: 'Rows match', ok: true }
          : {
              id: 'count',
              label: 'One row per customer',
              ok: false,
              expected: '20 rows',
              got: '61 rows',
            },
      ];
      return { passed: allPassed(checks), checks, output: [], ms: 5 };
    },
  };
}

function summary(): LearnSummary {
  const day = { date: '2026-12-24', minutes: 3, steps: 0, goalMet: false };
  return {
    goalMinutes: 20,
    today: day,
    streak: { current: 1, freeDaysLeft: 1, metToday: false },
    days: [day],
    progress: [],
    installed: null,
    review: [],
  };
}

const LEAK = 'Here:\n```sql\nSELECT name FROM t;\n```\nOr just add `WHERE rn = 1`.';

function routes(extra: (path: string, body: unknown) => unknown): RequestMock {
  const s = summary();
  const request: RequestMock = vi.fn();
  request.mockImplementation(async (path: string, options?: { body?: unknown }) => {
    const handled = extra(path, options?.body);
    if (handled !== undefined) return handled;
    if (path.startsWith('/playgrounds/summary')) return s;
    if (path.startsWith('/playgrounds/ai')) return { cap: 40, usedToday: 3, source: 'openai' };
    if (path.includes('/events')) {
      const body = options?.body as { type: string; contentHash: string };
      return {
        progress: {
          pluginId: 'sql',
          stepId: 'windows/latest',
          status: body.type === 'PASS' ? 'PASSED' : 'STARTED',
          contentHash: body.contentHash,
          attempts: 0,
          hintsUsed: 0,
          solutionSeen: false,
          seconds: 0,
          firstPassedAt: null,
          lastAt: '2026-12-24T18:00:00.000Z',
        },
        today: s.today,
        streak: s.streak,
      };
    }
    throw new Error(`unrouted ${path}`);
  });
  return request;
}

function page(stepId: string) {
  const deps: Partial<LearnDeps> = {
    loadFiles: async () => files,
    createRunner: () => fakeRunner(),
  };
  return (
    <LearnDepsProvider deps={deps}>
      <LearnStepPage pluginId="sql" lessonId="windows" stepId={stepId} />
    </LearnDepsProvider>
  );
}

// jsdom has no layout; CodeMirror measures text ranges after a change.
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
Range.prototype.getClientRects ??= emptyRects;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

/** Types into the CodeMirror editor, as a learner would. */
function typeCode(text: string) {
  const content = document.querySelector('.cm-content') as HTMLElement;
  const view = EditorView.findFromDOM(content)!;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
}

const bodiesTo = (request: RequestMock, end: string) =>
  request.mock.calls
    .filter(([path]) => String(path).endsWith(end))
    .map(([, options]) => (options as { body: Record<string, unknown> }).body);

const eventTypes = (request: RequestMock) =>
  bodiesTo(request, '/events').map((b) => b.type as string);

describe('the help ladder', () => {
  it('explains the red check without code, then offers a bigger hint and unlocks the solution', async () => {
    const { request } = renderLearn(page('latest'), {
      request: routes((path) =>
        path.endsWith('/tutor')
          ? {
              message: `You got 61 rows instead of 20. ${LEAK}`,
              question: 'Where can you filter a window result?',
              redacted: false,
              source: 'desktop',
            }
          : undefined,
      ),
    });
    expect(
      await screen.findByText('One row per customer', undefined, CHECK_WAIT),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2 · Explain the red check' }));

    const answer = await screen.findByTestId('ai-answer');
    expect(answer).toHaveTextContent('Offerpath AI · Why the check is red');
    expect(answer).toHaveTextContent('You got 61 rows instead of 20.');
    expect(answer).toHaveTextContent('Where can you filter a window result?');
    // The page guards the answer too: no code even when the API let some through.
    expect(answer).not.toHaveTextContent('SELECT name FROM t');
    expect(answer).not.toHaveTextContent('rn = 1');

    const [tutor] = bodiesTo(request, '/tutor');
    expect(tutor).toMatchObject({
      kind: 'EXPLAIN_ERROR',
      code: 'SELECT 1;\n',
      failedCheck: { label: 'One row per customer', expected: '20 rows', got: '61 rows' },
      step: { pluginTitle: 'SQL (PostgreSQL)', stepTitle: 'Latest order per customer' },
    });
    await waitFor(() => expect(eventTypes(request)).toContain('HINT'));

    // The next rung, and the solution needs no confirmation now.
    expect(screen.getByRole('button', { name: '2 · A bigger hint' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Solution' }));
    expect(await screen.findByRole('button', { name: 'Put it in the editor' })).toBeInTheDocument();
  });

  it("says when today's OpenAI limit is reached", async () => {
    renderLearn(page('latest'), {
      request: routes((path) => {
        if (path.endsWith('/tutor')) {
          throw problem(
            'too-many-requests',
            429,
            "You've used today's 40 Learn AI calls on your OpenAI key.",
          );
        }
        return undefined;
      }),
    });
    expect(
      await screen.findByText('One row per customer', undefined, CHECK_WAIT),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2 · Explain the red check' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/today's 40 Learn AI calls/);
    expect(
      await screen.findByText(/Offerpath AI uses your OpenAI key, 3 of 40 today/),
    ).toBeInTheDocument();
  });

  it('orders the AI rungs and counts them for the gate', () => {
    expect(nextAiRung([])).toBe('HINT');
    expect(nextAiRung(['EXPLAIN_ERROR', 'HINT'])).toBe('SHOW_APPROACH');
    expect(nextAiRung(['HINT', 'SHOW_APPROACH'])).toBeNull();
    const base = { passed: false, hintsOpened: 0, secondsOnStep: 5, confirmed: false };
    expect(solutionGate(base).allowed).toBe(false);
    expect(solutionGate({ ...base, aiRungs: ['EXPLAIN_ERROR'] }).allowed).toBe(true);
  });
});

describe('Ask about this lesson', () => {
  it('sends the question with the code and red checks, and shows the answer without code', async () => {
    const { request } = renderLearn(page('latest'), {
      request: routes((path) =>
        path.endsWith('/ask')
          ? {
              answer: `GROUP BY folds rows; a window keeps them. ${LEAK}`,
              redacted: true,
              source: 'desktop',
            }
          : undefined,
      ),
    });
    expect(
      await screen.findByText('One row per customer', undefined, CHECK_WAIT),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your question about this lesson'), {
      target: { value: 'just give me the query' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const answer = await screen.findByTestId('ask-answer');
    expect(answer).toHaveTextContent('GROUP BY folds rows; a window keeps them.');
    expect(answer).not.toHaveTextContent('SELECT name FROM t');
    expect(bodiesTo(request, '/ask')[0]).toMatchObject({
      question: 'just give me the query',
      code: 'SELECT 1;\n',
      failedChecks: [{ label: 'One row per customer' }],
    });
  });
});

describe('after a pass', () => {
  it('reviews the code line by line, in words', async () => {
    const { request } = renderLearn(page('latest'), {
      request: routes((path) =>
        path.endsWith('/review-code')
          ? {
              summary: 'It works.',
              lines: [
                {
                  quote: 'SELECT name',
                  problem: 'Ties would be dropped at random.',
                  better: 'Add a second sort key. `ORDER BY created_at DESC, id DESC)` is one way.',
                },
              ],
              redacted: false,
              source: 'desktop',
            }
          : undefined,
      ),
    });
    expect(
      await screen.findByText('One row per customer', undefined, CHECK_WAIT),
    ).toBeInTheDocument();
    // "I know this, test me": the lesson folds away; a pass counts the step done.
    fireEvent.click(screen.getByRole('button', { name: 'I know this, test me' }));
    expect(screen.queryByText('ROW_NUMBER numbers rows inside each group.')).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent(/Pass\s+and the step is done/);
    expect(screen.queryByRole('button', { name: '1 · Hint' })).toBeNull();

    typeCode('SELECT name FROM t;');
    expect(await screen.findByText('Step done.')).toBeInTheDocument();
    await waitFor(() => expect(eventTypes(request)).toContain('PASS'));
    const pass = bodiesTo(request, '/events').find((b) => b.type === 'PASS')!;
    expect(pass.attempt).toMatchObject({ hints: 0, solution: false });

    fireEvent.click(screen.getByRole('button', { name: 'Review my code' }));
    const review = await screen.findByTestId('code-review');
    const line = within(review).getByTestId('correction');
    expect(line).toHaveTextContent('SELECT name');
    expect(line).toHaveTextContent('Add a second sort key.');
    expect(line).not.toHaveTextContent('id DESC)');
    expect(bodiesTo(request, '/review-code')[0]).toMatchObject({
      code: 'SELECT name FROM t;',
      solution: 'SELECT name FROM t;\n',
    });
  });
});

describe('Practise saying it and explain it back', () => {
  const grade = {
    id: 'eb1',
    score: 6,
    covered: ['top N per group'],
    missed: [],
    corrections: [
      {
        quote: 'filter it in WHERE',
        problem: 'A window function cannot be used in WHERE.',
        better: 'Say you filter the numbered rows in an outer query.',
      },
    ],
    feedback: 'Name the outer query.',
    strongerAnswer: 'I number the rows per customer, then keep the first in an outer query.',
    review: false,
    source: 'desktop',
  };

  it('grades the "Say this in the interview" sentence in my words', async () => {
    const { request } = renderLearn(page('latest'), {
      request: routes((path) => (path.endsWith('/explain') ? grade : undefined)),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Practise saying it' }));
    const form = screen.getByRole('form', { name: 'Practise saying it' });
    fireEvent.change(within(form).getByLabelText('Your answer'), {
      target: { value: 'I use ROW_NUMBER and filter it in WHERE.' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Grade my answer' }));
    const result = await screen.findByTestId('explain-grade');
    expect(result).toHaveTextContent('6 / 10');
    expect(result).toHaveTextContent('filter it in WHERE');
    expect(result).toHaveTextContent('Say you filter the numbered rows in an outer query.');
    expect(bodiesTo(request, '/explain')[0]).toMatchObject({
      mode: 'say-it',
      spoken: false,
      keyPoints: ['For top N per group I use ROW_NUMBER over a partition.'],
    });
  });

  it('an explain step is graded, then done', async () => {
    const { request } = renderLearn(page('say-why'), {
      request: routes((path) => (path.endsWith('/explain') ? grade : undefined)),
    });
    expect(
      await screen.findByText('Why is a window function not the same as GROUP BY?'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your answer'), {
      target: { value: 'It keeps every row.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Grade my answer' }));
    expect(await screen.findByTestId('explain-grade')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(eventTypes(request)).toContain('PASS'));
    expect(bodiesTo(request, '/explain')[0]).toMatchObject({
      mode: 'explain-back',
      question: 'Why is a window function not the same as GROUP BY?',
      keyPoints: ['keeps every row', 'computes over related rows'],
    });
  });

  it('asks a lesson-wide question when the step has none of its own', () => {
    const lesson = {
      id: 'windows',
      title: 'Window functions',
      order: 5,
      interviewWeight: 2,
      topics: [],
      project: false,
      interview: 'A window keeps rows.',
      steps: [],
    };
    const step = {
      id: 'latest',
      key: 'windows/latest',
      title: 'Latest',
      kind: 'code' as const,
      hints: [],
      keyPoints: [],
      choices: [],
      extra: {},
      formerIds: [],
      variants: [],
      contentHash: 'x',
      interview: 'Use ROW_NUMBER.',
    };
    expect(explainQuestion({ ...lesson, steps: [step] }, step, 'explain-back')).toEqual({
      question:
        'Explain window functions to an interviewer: what it is, when you use it, and one thing to watch out for.',
      keyPoints: ['A window keeps rows.', 'Use ROW_NUMBER.'],
    });
  });
});

describe('review with a variant', () => {
  it('asks the same idea on a new task, and keeps progress on the step', async () => {
    checkedSteps.length = 0;
    const due = {
      ...summary(),
      progress: [
        {
          pluginId: 'sql',
          stepId: 'windows/latest',
          status: 'PASSED' as const,
          contentHash: 'x',
          attempts: 3,
          hintsUsed: 1,
          solutionSeen: false,
          seconds: 300,
          firstPassedAt: '2026-12-20T10:00:00.000Z',
          lastAt: '2026-12-20T10:00:00.000Z',
        },
      ],
      review: [
        {
          pluginId: 'sql',
          stepId: 'windows/latest',
          reason: 'HINT',
          dueAt: '2026-12-21T10:00:00.000Z',
          repetitions: 0,
          intervalDays: 1,
          hasVariant: false,
        },
      ],
    };
    const { request } = renderLearn(page('latest'), {
      request: routes((path) => (path.startsWith('/playgrounds/summary') ? due : undefined)),
    });
    expect(await screen.findByText("Show each customer's biggest order.")).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/the same idea on a new task/);
    await waitFor(() => expect(checkedSteps.length).toBeGreaterThan(0));
    expect(checkedSteps.at(-1)).toMatchObject({
      key: 'windows/latest',
      starter: 'SELECT 2;\n',
      solution: 'SELECT name, total FROM t;\n',
    });
    typeCode('SELECT name, total FROM t;');
    expect(await screen.findByText('Step done.')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        request.mock.calls.some(([path]) =>
          String(path).startsWith('/playgrounds/sql/steps/windows/latest/events'),
        ),
      ).toBe(true),
    );
  });
});
