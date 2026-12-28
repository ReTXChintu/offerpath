import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildDayPlan, type DayProgress } from '@offerpath/playgrounds';
import { describe, expect, it, vi } from 'vitest';

import { AI_OFFLINE_MESSAGE } from '../components/AiOffline';
import { ConceptExplainer } from '../features/concepts/ConceptExplainer';
import { ExerciseWorkspace } from '../features/exercise/ExerciseWorkspace';
import { RecallPage } from '../features/recall/RecallPage';
import { LearningSettings } from '../features/settings/Settings';
import { DesktopOfflineStrip } from '../features/today/DesktopOfflineStrip';
import { TodayPage } from '../features/today/TodayPage';
import { morningDue, morningMessage } from '../features/today/morning';
import type { TodayPlanView } from '../lib/plan';

import { problem, renderLearn, type RequestMock } from './harness';

// Monaco needs a real browser; a textarea stands in for it.
vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Code editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

type Route = (path: string, options?: { method?: string; body?: unknown }) => unknown;

function router(route: Route): RequestMock {
  return vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
    const out = route(path, options);
    if (out instanceof Error) throw out;
    return out;
  }) as RequestMock;
}

const ROUTINE = {
  id: 'r1',
  date: '2026-10-16T00:00:00.000Z',
  totalMinutes: 45,
  completedMinutes: 15,
  recallDue: 2,
  carriedCount: 0,
  items: [
    {
      id: 'i1',
      kind: 'LEARN',
      status: 'DONE',
      minutes: 15,
      title: 'Closures',
      rationale: 'Next on your roadmap',
      conceptId: 'c1',
      exerciseId: null,
      questionCount: 0,
      carriedFrom: null,
    },
    {
      id: 'i2',
      kind: 'INTERVIEW',
      status: 'PENDING',
      minutes: 30,
      title: 'Mock interview',
      rationale: 'Interview in 5 days',
      conceptId: null,
      exerciseId: null,
      questionCount: 0,
      carriedFrom: null,
    },
  ],
};

const PLAN: TodayPlanView = {
  date: '2026-10-16',
  startedAt: null,
  streak: 4,
  goal: {
    targetRoles: ['Frontend engineer'],
    targetCompanies: ['Acme'],
    locations: ['Remote'],
    targetDate: '2026-12-31',
    daysLeft: 76,
  },
  learning: ROUTINE,
  hunt: {
    todos: [
      {
        applicationId: 'a1',
        company: 'Acme',
        title: 'Frontend engineer',
        action: 'APPROVE',
        questions: 0,
      },
      {
        applicationId: 'a2',
        company: 'Globex',
        title: 'React developer',
        action: 'ANSWER',
        questions: 3,
      },
    ],
    approvals: 1,
    questions: 1,
  },
  interviews: [
    {
      interview: { round: 'Technical round', scheduledAt: '2026-10-21T10:00:00Z' },
      applicationId: 'a3',
      company: 'Initech',
      title: 'Full-stack engineer',
      daysLeft: 5,
      technologies: [
        { id: 't-react', name: 'React', onRoadmap: true },
        { id: 't-next', name: 'Next.js', onRoadmap: false },
      ],
    },
  ],
  skillGaps: [
    {
      skill: 'Next.js',
      jobs: 12,
      technology: { id: 't-next', name: 'Next.js', slug: 'nextjs' },
      onRoadmap: false,
    },
    { skill: 'GraphQL', jobs: 4, technology: null, onRoadmap: false },
  ],
  desktopOnline: true,
};

const DAY_PLAN = buildDayPlan({
  todos: [
    {
      applicationId: 'a1',
      company: 'Acme',
      title: 'Frontend engineer',
      action: 'APPROVE',
      questions: 0,
    },
    {
      applicationId: 'a2',
      company: 'Globex',
      title: 'React developer',
      action: 'ANSWER',
      questions: 3,
    },
  ],
  reviews: [{ pluginId: 'sql', lessonId: 'joins', stepId: 's1', title: 'SQL · Inner joins' }],
  interview: {
    prepId: 'p1',
    company: 'Initech',
    role: 'Full-stack engineer',
    scheduledAt: '2099-10-21T10:00:00Z',
    questions: [
      { id: 'q1', topic: 'Caching', question: 'How do you cache?', score: 5, answeredAt: 'x' },
    ],
  },
  learn: [
    {
      kind: 'next',
      key: 'sql/x',
      title: 'SQL · Indexes, step 1 of 3',
      minutes: 6,
      target: { pluginId: 'sql', lessonId: 'indexes', stepId: 'x' },
    },
  ],
  now: new Date('2099-10-16T07:00:00Z'),
  timeZone: 'UTC',
});

describe('Today', () => {
  function todayRoutes(
    overrides: Partial<TodayPlanView> = {},
    day: { progress?: DayProgress; desktopOnline?: boolean } = {},
  ) {
    let progress: DayProgress = day.progress ?? {
      done: [],
      skipped: [],
      current: null,
      finished: false,
    };
    const view = () => ({
      date: '2099-10-16',
      startedAt: null,
      plan: DAY_PLAN,
      progress,
      desktopOnline: day.desktopOnline ?? true,
    });
    return router((path, options) => {
      if (path === '/today') return { ...PLAN, ...overrides };
      if (path.startsWith('/today/plan/progress')) {
        progress = options?.body as DayProgress;
        return view();
      }
      if (path.startsWith('/today/plan')) return view();
      if (path === '/goal/skill-gaps/add') return undefined;
      if (path === '/recall/due') return [];
      if (path.startsWith('/playgrounds/summary')) {
        const d = { date: '2026-10-16', minutes: 2, steps: 1, goalMet: false };
        return {
          goalMinutes: 20,
          today: d,
          streak: { current: 9, freeDaysLeft: 1, metToday: false },
          days: [d],
          progress: [],
          installed: null,
          review: [],
          mission: 'campfire-wrong-episode/mission',
        };
      }
      if (path === '/interview-preps') return { preps: [] };
      if (path.startsWith('/calendar/reminders'))
        return { items: [], google: { linked: false, error: null } };
      return null;
    });
  }

  it('says the most pressing fact, shows the plan, the goal and skill gaps', async () => {
    renderLearn(<TodayPage />, { request: todayRoutes() });

    expect(await screen.findByRole('heading', { name: '2 things need you' })).toBeInTheDocument();
    const day = screen.getByRole('list', { name: 'Your day' });
    expect(
      within(day)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining('Needs you'),
      expect.stringContaining('Review'),
      expect.stringContaining('Initech: 1 weak answer'),
      expect.stringContaining('Learn: Indexes'),
    ]);
    expect(screen.getByRole('button', { name: 'Start my day' })).toBeInTheDocument();
    // Goal and streak; Learn's card with its routine.
    expect(screen.getByRole('heading', { name: 'Goal: Frontend engineer' })).toBeInTheDocument();
    expect(await screen.findByText('9-day streak')).toBeInTheDocument();
    expect(
      await screen.findByText('2 / 20 min today · streak 9 days (1 free day left this week)'),
    ).toBeInTheDocument();
    // Skill gaps.
    expect(screen.getByText('12 jobs')).toBeInTheDocument();
    expect(screen.getByText('4 jobs · not in the catalogue yet')).toBeInTheDocument();
  });

  it('plays the day: start, open a step’s page, done, skip, stop for now', async () => {
    const user = userEvent.setup();
    const { request, navigator } = renderLearn(<TodayPage />, { request: todayRoutes() });
    await user.click(await screen.findByRole('button', { name: 'Start my day' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(expect.stringContaining('/today/plan/progress'), {
        method: 'PUT',
        body: { done: [], skipped: [], current: 'needs-you', finished: false },
      }),
    );
    expect(await screen.findByText('Step 1 of 4')).toBeInTheDocument();
    // Approvals are only linked: each one opens its own page.
    expect(screen.getByText(/Nothing is sent from here/)).toBeInTheDocument();
    const items = screen.getByRole('list', { name: 'Needs you: what is in it' });
    await user.click(within(items).getAllByRole('button', { name: 'Open' })[0]!);
    expect(navigator.navigate).toHaveBeenCalledWith('/applications/a1', undefined);
    expect(screen.queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done, next' }));
    expect(await screen.findByText('Step 2 of 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Step 3 of 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open the workspace' }));
    expect(navigator.navigate).toHaveBeenCalledWith('/interview-prep/p1', undefined);

    await user.click(screen.getByRole('button', { name: 'Stop for now' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(expect.stringContaining('/today/plan/progress'), {
        method: 'PUT',
        body: { done: ['needs-you'], skipped: ['review'], current: null, finished: false },
      }),
    );
    expect(await screen.findByRole('button', { name: 'Continue my day' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your day · 2 of 4 done' })).toBeInTheDocument();
  });

  it('picks up later the same day where it stopped', async () => {
    const user = userEvent.setup();
    renderLearn(<TodayPage />, {
      request: todayRoutes(
        {},
        {
          progress: { done: ['needs-you', 'review'], skipped: [], current: null, finished: false },
        },
      ),
    });
    await user.click(await screen.findByRole('button', { name: 'Continue my day' }));
    expect(await screen.findByText('Step 3 of 4')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Initech: 1 weak answer' })).toBeInTheDocument();
  });

  it('says on the web what waits for the desktop while it is offline', async () => {
    renderLearn(<TodayPage />, {
      request: todayRoutes(
        {},
        {
          desktopOnline: false,
          progress: { done: [], skipped: [], current: 'interview', finished: false },
        },
      ),
    });
    expect(await screen.findByText(/Grading waits for your desktop/)).toBeInTheDocument();
  });

  it('shows the desktop slot and the side panels', async () => {
    renderLearn(<TodayPage agent={<div>Agent is idle</div>} side={<div>Morning</div>} />, {
      request: todayRoutes({ desktopOnline: false }),
    });
    expect(await screen.findByText('Agent is idle')).toBeInTheDocument();
    expect(screen.getByText('Morning')).toBeInTheDocument();
  });

  it('puts a skill gap on the roadmap', async () => {
    const user = userEvent.setup();
    const { request } = renderLearn(<TodayPage />, { request: todayRoutes() });
    await user.click(await screen.findByRole('button', { name: 'Add to roadmap' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/goal/skill-gaps/add', {
        method: 'POST',
        body: { technologyId: 't-next' },
      }),
    );
  });
});

describe('the morning notification', () => {
  it('is due once a day at its time, never hours late, and never when off', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 24, h, m);
    expect(morningDue(at(8, 29), '08:30', null)).toBe(false);
    expect(morningDue(at(8, 30), '08:30', null)).toBe(true);
    expect(morningDue(at(9, 0), '08:30', '2026-12-24')).toBe(false);
    expect(morningDue(at(9, 0), '08:30', '2026-12-23')).toBe(true);
    expect(morningDue(at(13, 0), '08:30', null)).toBe(false);
    expect(morningDue(at(8, 30), 'off', null)).toBe(false);
  });

  it('says what the day holds and asks for the press', () => {
    const view = {
      date: '2099-10-16',
      startedAt: null,
      plan: DAY_PLAN,
      progress: { done: [], skipped: [], current: null, finished: false },
      desktopOnline: true,
    };
    expect(morningMessage(view)).toEqual({
      title: `Your day is ready · ${DAY_PLAN.minutes} min`,
      body: '2 things need you. Open Offerpath and press Start my day.',
    });
  });
});

describe('learning settings', () => {
  const SETTINGS = {
    models: { fast: 'haiku', reasoning: 'opus', tutor: null },
    options: [
      { id: 'haiku', label: 'Claude Haiku' },
      { id: 'sonnet', label: 'Claude Sonnet' },
      { id: 'opus', label: 'Claude Opus' },
    ],
    desktop: { online: false, claudeAvailable: false, detail: null, version: null },
  };

  it('chooses Claude models per kind of work, with no vendors or keys', async () => {
    const user = userEvent.setup();
    const request = router((_path, options) =>
      options?.method === 'PUT'
        ? { ...SETTINGS, models: { ...SETTINGS.models, ...(options.body as object) } }
        : SETTINGS,
    );
    renderLearn(<LearningSettings />, { request });

    expect(await screen.findByText('Desktop offline')).toBeInTheDocument();
    expect(screen.getByText(AI_OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(/api key|openai|gemini|vendor/i)).toBeNull();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Quick work' }), 'sonnet');
    await user.click(screen.getByRole('button', { name: 'Save models' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/settings/ai', {
        method: 'PUT',
        body: { fast: 'sonnet', reasoning: 'opus', tutor: null },
      }),
    );
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });
});

describe('offline desktop', () => {
  it('shows the strip only when the desktop is offline', async () => {
    renderLearn(<DesktopOfflineStrip />, {
      request: router(() => ({ online: false, desktop: null })),
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your desktop is offline. Learning, review and approvals work here.',
    );
  });

  it('says nothing when the desktop is online', async () => {
    const { request } = renderLearn(<DesktopOfflineStrip />, {
      request: router(() => ({ online: true, desktop: { version: '0.1.0' } })),
    });
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(screen.queryByText(/Your desktop is offline/)).toBeNull();
  });

  it('explains an explainer that waits for the desktop, and offers to try again', async () => {
    renderLearn(
      <ConceptExplainer
        conceptId="c1"
        concept={{ name: 'Closures', description: 'Functions and scope.', commonMistakes: [] }}
      />,
      { request: router(() => problem('ai-unavailable', 503, 'No desktop is connected.')) },
    );
    expect(await screen.findByText(AI_OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByText('Functions and scope.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('runs recall with no AI at all', async () => {
    const user = userEvent.setup();
    const request = router((path) => {
      if (path === '/recall/due') {
        return [
          {
            id: 'q1',
            conceptId: 'c1',
            conceptName: 'Closures',
            technologyName: 'JavaScript',
            prompt: 'What does a closure keep?',
            options: ['A copy of the values', 'A reference to its scope'],
          },
        ];
      }
      if (path === '/recall/answer') {
        return {
          correct: true,
          correctIndex: 1,
          explanation: 'It keeps the scope itself.',
          nextDueAt: '2026-10-20T00:00:00Z',
        };
      }
      return null;
    });
    renderLearn(<RecallPage />, { request });
    await user.click(await screen.findByRole('button', { name: 'A reference to its scope' }));
    expect(await screen.findByText('It keeps the scope itself.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Reviews done')).toBeInTheDocument();
    expect(screen.getByText(/1 of 1 right/)).toBeInTheDocument();
  });
});

describe('the exercise workspace', () => {
  const EXERCISE = {
    id: 'e1',
    conceptId: 'c1',
    slug: 'sum',
    title: 'Sum an array',
    kind: 'CODE',
    difficulty: 1,
    language: 'javascript',
    assistanceLevel: 2,
    objective: 'Return the sum of the numbers.',
    requirements: null,
    functionSignature: 'function sum(xs)',
    starterCode: 'function sum(xs) {\n}\n',
    examples: [],
    visibleTestNames: ['sums'],
    estimatedMinutes: 10,
    aiAssistanceEnabled: true,
    brokenCode: null,
    requiresDiagnosis: false,
  };

  function routes(hint: () => unknown) {
    return router((path, options) => {
      if (path === '/exercises/e1') return EXERCISE;
      if (path === '/exercises/e1/attempts') {
        return {
          attemptId: 'at1',
          exercise: EXERCISE,
          openedAt: '2026-10-16T08:00:00Z',
          draftCode: null,
          draftSavedAt: null,
          solvedAt: null,
        };
      }
      if (path === '/ai/hint') return hint();
      if (path === '/sessions' && options?.method === 'POST') return { id: 's1', durationMs: 0 };
      return undefined;
    });
  }

  it('keeps the editor working and explains hints that wait for the desktop', async () => {
    const user = userEvent.setup();
    renderLearn(<ExerciseWorkspace exerciseId="e1" />, {
      request: routes(() => problem('ai-unavailable', 503)),
    });
    await user.click(await screen.findByRole('button', { name: 'Start' }));
    const editor = await screen.findByRole('textbox', { name: 'Code editor' });
    await waitFor(() => expect(editor).toHaveValue('function sum(xs) {\n}\n'));

    fireEvent.click(screen.getByText('Small hint'));
    expect(await screen.findByText(AI_OFFLINE_MESSAGE)).toBeInTheDocument();
    // Not presented as the assistance gate.
    expect(screen.queryByText('Show it anyway')).toBeNull();
  });

  it('shows a hint as plain text, never as a code block', async () => {
    const user = userEvent.setup();
    renderLearn(<ExerciseWorkspace exerciseId="e1" />, {
      request: routes(() => ({
        hint: { response: 'Which value does the loop start from?' },
        intervention: null,
      })),
    });
    await user.click(await screen.findByRole('button', { name: 'Start' }));
    fireEvent.click(await screen.findByText('Small hint'));
    const hint = await screen.findByText('Which value does the loop start from?');
    expect(hint.closest('.card')!.querySelector('pre, code, .code-block')).toBeNull();
  });
});
