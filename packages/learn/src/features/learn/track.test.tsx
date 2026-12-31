import type { LearnSummary, StepProgressView } from '@offerpath/playgrounds';
import { catalogue } from '@offerpath/plugins';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';

import { LearnHome } from './LearnHome';
import { LearnTrackPage } from './LearnTrack';
import { LearnPathPage } from './PathPage';
import { LearnPluginPage } from './PluginPage';
import { LearnProgressPage } from './ProgressPage';

vi.mock('./theme', () => ({ useLearnDark: () => undefined }));

const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();

const lesson = (id: string, order: number, topic: string, over: Record<string, unknown> = {}) => ({
  id,
  order,
  topic,
  why: `Needed: ${topic}.`,
  covers: 'basics',
  familiarity: 'NEW',
  status: 'READY',
  error: null,
  content: null,
  learnedAt: null,
  ...over,
});

/** A prep with one topic a plugin teaches and one it doesn't, and half its questions answered. */
const PREP = {
  id: 'gravity',
  company: 'Gravity',
  role: 'Backend developer',
  jobDescription: null,
  technologies: [],
  scheduledAt: soon,
  status: 'READY',
  error: null,
  generatedBy: 'desktop',
  plan: null,
  fit: null,
  companyBrief: null,
  lessons: [lesson('l1', 0, 'Window functions'), lesson('l2', 1, 'Elasticsearch relevance')],
  jdSource: null,
  applicationId: null,
  questions: [],
  progress: { answered: 5, total: 10, averageScore: 8 },
  includeDsa: false,
  resume: null,
  mockInterviews: [],
  createdAt: soon,
};

const windows = catalogue
  .find((p) => p.manifest.id === 'sql')!
  .lessons.find((l) => l.id === 'windows')!;

const passed = (stepId: string): StepProgressView => ({
  pluginId: 'sql',
  stepId,
  status: 'PASSED',
  contentHash: 'x',
  attempts: 0,
  hintsUsed: 0,
  solutionSeen: false,
  seconds: 60,
  firstPassedAt: '2026-12-27T10:00:00.000Z',
  lastAt: '2026-12-27T10:00:00.000Z',
});

function summary(progress: StepProgressView[] = []): LearnSummary {
  const day = { date: '2026-12-28', minutes: 12, steps: 0, goalMet: false };
  return {
    goalMinutes: 20,
    today: day,
    streak: { current: 3, freeDaysLeft: 1, metToday: false },
    days: [day],
    progress,
    installed: null,
    review: [],
  };
}

function routes(s: LearnSummary): RequestMock {
  const request: RequestMock = vi.fn();
  request.mockImplementation(async (path: string) => {
    if (path.startsWith('/playgrounds/summary')) return s;
    if (path === '/interview-preps') return { preps: [PREP] };
    if (path === '/interview-preps/gravity') return PREP;
    if (path === '/review/queue')
      return {
        cards: [],
        due: 0,
        bySource: { plugin: 0, prep: 0, mock: 0, explain: 0, practice: 0, recall: 0 },
      };
    return null;
  });
  return request;
}

describe('Learn tracks', () => {
  it("turns the interview's Learn first into a track: plugin lessons, and its own lesson for the rest", async () => {
    renderLearn(<LearnTrackPage prepId="gravity" />, { request: routes(summary()) });
    const hands = await screen.findByRole('group', { name: 'Learn lessons' });
    expect(within(hands).getByText('SQL (PostgreSQL) · Window functions')).toBeInTheDocument();
    const written = screen.getByRole('region', { name: 'Written for this interview' });
    expect(
      within(written).getByRole('button', { name: /Elasticsearch relevance/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('0/2 done')).toBeInTheDocument();
    // Questions 40% (5 of 10 at 8/10), track 0%: half each.
    expect(screen.getByText('20%')).toBeInTheDocument();
  });

  it('passing a lesson moves the track and adds to the readiness', async () => {
    const all = summary(windows.steps.map((s) => passed(s.key)));
    renderLearn(<LearnTrackPage prepId="gravity" />, { request: routes(all) });
    const hands = await screen.findByRole('group', { name: 'Learn lessons' });
    expect(
      await within(hands).findByRole('button', {
        name: 'Open SQL (PostgreSQL) · Window functions',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('1/2 done')).toBeInTheDocument();
    // Track 50%, questions 40%: 45%.
    expect(screen.getByText('45%')).toBeInTheDocument();
  });

  it('every lesson shows which interview it helps', async () => {
    renderLearn(<LearnPluginPage pluginId="sql" />, { request: routes(summary()) });
    const lessonCard = await screen.findByRole('region', { name: /Window functions/ });
    expect(
      await within(lessonCard).findByRole('link', { name: 'Helps: Gravity interview' }),
    ).toHaveAttribute('href', '#/interview/gravity/learn');
    expect(
      within(screen.getByRole('region', { name: /Lesson 1: Basics/ })).queryByText(/Helps:/),
    ).toBeNull();
  });

  it("Learn home shows the next interview's track; Path lists it by interview", async () => {
    renderLearn(<LearnHome />, { request: routes(summary()) });
    const track = await screen.findByRole('article', { name: 'Track: Gravity interview' });
    expect(within(track).getByText('SQL (PostgreSQL) · Window functions')).toBeInTheDocument();
    expect(within(track).getByText('written lesson')).toBeInTheDocument();
  });

  it('Path has a view by interview', async () => {
    renderLearn(<LearnPathPage />, { request: routes(summary()) });
    (await screen.findByRole('button', { name: /By interview/ })).click();
    const t = await screen.findByRole('region', { name: 'Track: Gravity interview' });
    expect(within(t).getByText('0 of 2 lessons · 0%')).toBeInTheDocument();
    // The written lesson was opened (READY): it comes first.
    expect(within(t).getByText('Next: Elasticsearch relevance')).toBeInTheDocument();
  });

  it('the one Progress page has the interviews, learning and the hunt', async () => {
    renderLearn(<LearnProgressPage hunt={<p>Funnel here</p>} />, { request: routes(summary()) });
    expect(await screen.findByRole('heading', { name: 'Progress' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Gravity: 20% ready')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hunt' })).toBeInTheDocument();
    expect(screen.getByText('Funnel here')).toBeInTheDocument();
  });
});
