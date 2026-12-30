import { EditorView } from '@codemirror/view';
import type { CheckRun, LearnSummary, StepProgressView } from '@offerpath/playgrounds';
import { allPassed } from '@offerpath/playgrounds';
import type { PluginRunner } from '@offerpath/playgrounds/browser';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeNavigator, renderLearn, type RequestMock } from '../../__tests__/harness';
import { LearnDepsProvider } from '../learn/deps';
import { readDraft } from '../learn/drafts';
import { OLD_MISSIONS_KEY, oldMedalRecords } from '../learn/old-medals';
import { LearnStepPage } from '../learn/StepPage';
import { TodayLearnCard } from '../learn/TodayLearnCard';

import { MissionCard } from './MissionCard';
import { MissionRedirect } from './MissionRedirect';

const FIRST = 'spendlog-double-payment/mission';
const SECOND = 'campfire-wrong-episode/mission';

function progress(stepId: string, extra: Partial<StepProgressView>): StepProgressView {
  return {
    pluginId: 'missions',
    stepId,
    status: 'PASSED',
    contentHash: 'h',
    attempts: 0,
    hintsUsed: 0,
    solutionSeen: false,
    seconds: 0,
    firstPassedAt: '2026-12-20T10:00:00.000Z',
    lastAt: '2026-12-20T10:00:00.000Z',
    ...extra,
  };
}

function summary(partial: Partial<LearnSummary> = {}): LearnSummary {
  const day = { date: '2026-12-24', minutes: 0, steps: 0, goalMet: false };
  return {
    goalMinutes: 20,
    today: day,
    streak: { current: 0, freeDaysLeft: 1, metToday: false },
    days: [day],
    progress: [],
    installed: null,
    review: [],
    mission: FIRST,
    ...partial,
  };
}

type Body = { type?: string; medal?: Record<string, unknown>; records?: unknown[] };

function routes(s: LearnSummary, won: (body: Body) => string | null = () => null): RequestMock {
  const request: RequestMock = vi.fn();
  request.mockImplementation(
    async (path: string, options?: { method?: string; body?: unknown }) => {
      const body = (options?.body ?? {}) as Body;
      if (path.startsWith('/playgrounds/summary')) return s;
      if (path === '/playgrounds/mission/swap') return { mission: SECOND };
      if (path === '/playgrounds/missions/medals/import') return { imported: 1, progress: [] };
      if (path.includes('/events'))
        return {
          progress: progress(FIRST, { status: body.type === 'PASS' ? 'PASSED' : 'STARTED' }),
          today: s.today,
          streak: s.streak,
          ...(body.type === 'PASS' ? { won: won(body), newBest: false } : {}),
        };
      return null;
    },
  );
  return request;
}

afterEach(() => window.localStorage.clear());

vi.mock('../learn/theme', () => ({ useLearnDark: () => undefined }));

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

const installedPlugin = (pluginId: string) => ({
  pluginId,
  version: '1.0.0',
  installedAt: '2026-12-01T00:00:00.000Z',
});

describe("Today's session about a skill the matches ask for", () => {
  it('is named after the skill, starts with its steps, and the mission is an extra', async () => {
    const s = summary({
      focus: { skill: 'AWS', jobs: 74, pluginId: 'aws', lessonId: null },
      installed: ['missions', 'aws'].map(installedPlugin),
    });
    renderLearn(<TodayLearnCard />, { request: routes(s) });
    expect(
      await screen.findByRole('heading', { name: "Today's 20 minutes: AWS" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/74 of your best matches ask for AWS/)).toBeInTheDocument();
    expect(screen.getAllByText(/Your matches ask for it/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/, step 1 of \d+/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/install it, then start with/)).not.toBeInTheDocument();
    expect(screen.getByText(/Daily mission · extra, if you have time/)).toBeInTheDocument();
  });

  it('asks to install the plugin first when it is not installed', async () => {
    const s = summary({
      focus: { skill: 'AWS', jobs: 74, pluginId: 'aws', lessonId: null },
      installed: ['missions'].map(installedPlugin),
    });
    renderLearn(<TodayLearnCard />, { request: routes(s) });
    expect(await screen.findByText(/install it, then start with/)).toBeInTheDocument();
  });
});

describe('MissionCard', () => {
  it("shows today's mission from the plugin, its medals, and swaps it on the account", async () => {
    const s = summary({
      progress: [progress(SECOND, { medal: 'SILVER', silverOn: '2026-12-20' })],
    });
    const navigator = fakeNavigator();
    const { request } = renderLearn(<MissionCard />, { request: routes(s), navigator });
    expect(
      await screen.findByRole('heading', { name: 'The payment that came twice' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/SpendLog counted both/)).toBeInTheDocument();
    expect(screen.getByText('SpendLog')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Every button plays the last episode: silver' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Solve it' }));
    expect(navigator.navigate).toHaveBeenCalledWith(
      '/learn/missions/spendlog-double-payment/mission',
      undefined,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Give me another one' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/playgrounds/mission/swap', {
        method: 'POST',
        body: expect.objectContaining({}),
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Every button plays the last episode' }),
    ).toBeInTheDocument();
  });

  it('offers a gold run three days after silver', async () => {
    const s = summary({
      progress: [progress(FIRST, { medal: 'SILVER', silverOn: '2026-12-20' })],
    });
    renderLearn(<MissionCard />, { request: routes(s) });
    expect(await screen.findByText('Gold run')).toBeInTheDocument();
  });
});

describe('a mission step', () => {
  /** Bronze when the code has `return`, silver when it also uses a Set. */
  function medalRunner(): PluginRunner {
    return {
      warm: () => undefined,
      dispose: () => undefined,
      async check(_step, code): Promise<CheckRun> {
        const works = code.includes('return');
        const checks = [
          { id: 'test-1', label: 'Finds the dinner that came twice', ok: works },
          {
            id: 'test-2',
            label: 'Two years of messages, in under 1.5 seconds.',
            ok: works && code.includes('Set'),
            stretch: true,
            ...(works ? {} : { message: 'Runs once every other check passes.' }),
          },
        ];
        return { passed: allPassed(checks), checks, output: [], ms: 5 };
      },
    };
  }

  it('is problem first, and sends each better pass with how it went; the API says the medal', async () => {
    const request = routes(summary(), (body) => (body.medal?.stretch ? 'SILVER' : 'BRONZE'));
    renderLearn(
      <LearnDepsProvider deps={{ createRunner: () => medalRunner() }}>
        <LearnStepPage pluginId="missions" lessonId="spendlog-double-payment" stepId="mission" />
      </LearnDepsProvider>,
      { request },
    );
    expect(
      await screen.findByRole('heading', { name: 'The payment that came twice' }),
    ).toBeInTheDocument();
    // The idea stays folded: problem first.
    expect(screen.getByText('Problem first.')).toBeInTheDocument();
    expect(screen.queryByText(/Hash maps and sets\./)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'I know this, test me' })).not.toBeInTheDocument();

    typeCode('function findRepeats() { return []; }');
    expect(await screen.findByText('Bronze!')).toBeInTheDocument();
    expect(screen.getByText('Stretch goal ·')).toBeInTheDocument();

    typeCode('function findRepeats() { const s = new Set(); return []; }');
    expect(await screen.findByText('Silver!')).toBeInTheDocument();
    // Silver unfolds the idea.
    expect(await screen.findByText(/Hash maps and sets\./)).toBeInTheDocument();

    const passes = request.mock.calls
      .filter(([p, o]) => p.includes('/events') && (o?.body as Body).type === 'PASS')
      .map(([, o]) => (o?.body as Body).medal);
    expect(passes).toEqual([
      expect.objectContaining({ stretch: false, helped: false, fromScratch: true }),
      expect.objectContaining({ stretch: true, helped: false, fromScratch: true }),
    ]);
  });

  it('counts opening the idea as help', async () => {
    const request = routes(summary(), () => null);
    renderLearn(
      <LearnDepsProvider deps={{ createRunner: () => medalRunner() }}>
        <LearnStepPage pluginId="missions" lessonId="spendlog-double-payment" stepId="mission" />
      </LearnDepsProvider>,
      { request },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Teach me the idea' }));
    expect(await screen.findByText(/Hash maps and sets\./)).toBeInTheDocument();
    typeCode('function findRepeats() { return new Set(); }');
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        expect.stringContaining('/events'),
        expect.objectContaining({
          body: expect.objectContaining({
            type: 'PASS',
            medal: expect.objectContaining({ stretch: true, helped: true }),
          }),
        }),
      ),
    );
  });
});

describe('the old localStorage medals', () => {
  const old = {
    records: {
      'spendlog-double-payment': {
        medal: 'SILVER',
        solvedOn: '2026-12-01',
        silverOn: '2026-12-02',
        bestSeconds: 321,
      },
      'campfire-wrong-episode': { medal: null, draft: 'function makeButtons() {}' },
    },
    today: { day: '2026-12-02', missionId: 'spendlog-double-payment' },
    days: ['2026-12-01', '2026-12-02'],
  };

  it('are read into import records and drafts', () => {
    expect(oldMedalRecords(JSON.stringify(old))).toEqual({
      records: [
        {
          stepId: FIRST,
          medal: 'SILVER',
          bronzeOn: '2026-12-01',
          silverOn: '2026-12-02',
          bestSeconds: 321,
        },
      ],
      drafts: [{ stepKey: SECOND, code: 'function makeButtons() {}' }],
    });
    expect(oldMedalRecords('{oops')).toEqual({ records: [], drafts: [] });
  });

  it('go to the account once, then the old key is gone', async () => {
    window.localStorage.setItem(OLD_MISSIONS_KEY, JSON.stringify(old));
    const request = routes(summary());
    renderLearn(<MissionCard />, { request });
    await screen.findByRole('heading', { name: 'The payment that came twice' });
    expect(request).toHaveBeenCalledWith('/playgrounds/missions/medals/import', {
      method: 'POST',
      body: { records: [expect.objectContaining({ stepId: FIRST, medal: 'SILVER' })] },
    });
    expect(window.localStorage.getItem(OLD_MISSIONS_KEY)).toBeNull();
    expect(readDraft('missions', SECOND)).toBe('function makeButtons() {}');
  });
});

describe('the old mission URL', () => {
  it("opens the mission's step in the plugin", async () => {
    const navigator = fakeNavigator();
    renderLearn(<MissionRedirect missionId="trippin-undo" />, { navigator });
    await waitFor(() =>
      expect(navigator.navigate).toHaveBeenCalledWith('/learn/missions/trippin-undo/mission', {
        replace: true,
      }),
    );
  });
});
