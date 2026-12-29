import type {
  AgentStatus,
  AppSettings,
  CommandName,
  HuntClient,
  SetupStatus,
  SyncStatus,
} from '@offerpath/hunt';
import type { LearnClient } from '@offerpath/learn';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { tauriCallAudio, tauriLearnClient, tauriPlaygrounds } from './learn';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve(null)) }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(() => Promise.resolve(null)) }));

function setupStatus(setupCompleted: boolean): SetupStatus {
  return {
    claude: {
      installed: true,
      path: 'claude',
      version: '2.1.0',
      authenticated: true,
      authMethod: null,
      account: null,
      subscription: null,
      error: null,
    },
    chrome: {
      installed: true,
      path: 'chrome',
      version: '140',
      extensionInstalled: true,
      extensionVersion: '1.0',
      profilesChecked: [],
      error: null,
    },
    browser: {
      listening: true,
      paired: null,
      connected: false,
      extensionVersion: null,
      latestVersion: '1.0.0',
      requests: [],
      folder: 'C:/Offerpath/chrome-extension',
    },
    backend: {
      configured: false,
      connected: false,
      pending: 0,
      lastSyncAt: null,
      lastError: null,
      target: null,
      syncing: false,
    },
    profile: { ready: true, missing: [], hasMasterResume: true },
    mockMode: false,
    setupCompleted,
    dataDir: 'C:/Offerpath',
  };
}

function agentStatus(over: Partial<AgentStatus> = {}): AgentStatus {
  return {
    state: 'IDLE',
    runId: null,
    runKind: null,
    currentActivity: null,
    progress: null,
    stats: {
      jobsDiscovered: 0,
      jobsNew: 0,
      duplicatesRemoved: 0,
      jobsAnalyzed: 0,
      relevant: 0,
      awaitingApproval: 0,
      approved: 0,
      applied: 0,
      manualAction: 0,
      errors: 0,
      claudeCostUsd: 0,
    },
    startedAt: null,
    error: null,
    mock: false,
    paused: false,
    queued: 0,
    ...over,
  };
}

function fakeClient(answers: Partial<Record<CommandName, unknown>>) {
  const invoke = vi.fn(async (command: CommandName) => answers[command] ?? null);
  const client: HuntClient = {
    invoke: invoke as unknown as HuntClient['invoke'],
    listen: vi.fn(async () => () => undefined) as unknown as HuntClient['listen'],
  };
  return { client, invoke };
}

function syncStatus(configured: boolean): SyncStatus {
  return {
    configured,
    connected: configured,
    pending: 0,
    lastSyncAt: null,
    lastError: null,
    target: configured ? 'me@example.com @ http://localhost:50005' : null,
    syncing: false,
  };
}

const TODAY = {
  date: '2026-10-16',
  startedAt: null,
  streak: 3,
  goal: null,
  learning: {
    id: 'r1',
    date: '2026-10-16T00:00:00.000Z',
    totalMinutes: 30,
    completedMinutes: 0,
    recallDue: 0,
    carriedCount: 0,
    items: [
      {
        id: 'i1',
        kind: 'LEARN',
        status: 'PENDING',
        minutes: 30,
        title: 'Closures',
        rationale: 'Next on your roadmap',
        conceptId: 'c1',
        exerciseId: null,
        questionCount: 0,
        carriedFrom: null,
      },
    ],
  },
  hunt: { todos: [], approvals: 0, questions: 0 },
  interviews: [],
  skillGaps: [],
  desktopOnline: true,
};

/** "Start my day": today's plan, nothing played yet. */
const DAY = {
  date: '2026-10-16',
  startedAt: null,
  plan: {
    heading: '1 thing to do today',
    note: null,
    minutes: 12,
    budget: 35,
    steps: [
      {
        id: 'learn',
        title: 'Learn: Joins',
        detail: 'SQL · Joins, step 1 of 4',
        minutes: 12,
        items: [],
        target: { kind: 'learn-step', pluginId: 'sql', lessonId: 'joins', stepId: 's1' },
      },
    ],
  },
  progress: { done: [], skipped: [], current: null, finished: false },
  desktopOnline: true,
};

/** The learning side's API, answered by path. */
function fakeLearn(routes: Record<string, unknown> = {}) {
  const request = vi.fn(async (path: string) => {
    if (path in routes) return routes[path];
    // Learn's summary carries the device's zone.
    if (path.startsWith('/playgrounds/summary?') && '/playgrounds/summary' in routes)
      return routes['/playgrounds/summary'];
    if (path === '/today') return TODAY;
    if (path.startsWith('/today/plan')) return DAY;
    if (path === '/recall/due') return [];
    return null;
  });
  const client: LearnClient = { request: request as LearnClient['request'] };
  return { client, request };
}

function renderApp(
  path: string,
  answers: Partial<Record<CommandName, unknown>> = {},
  learnRoutes: Record<string, unknown> = {},
) {
  const { client, invoke } = fakeClient({
    get_setup_status: setupStatus(true),
    get_agent_status: agentStatus(),
    get_sync_status: syncStatus(true),
    list_notifications: [],
    ...answers,
  });
  const learn = fakeLearn(learnRoutes);
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App client={client} learnClient={learn.client} history={history} requireTauri={false} />);
  return { history, invoke, learnRequest: learn.request };
}

const SETTINGS: AppSettings = {
  jobSources: [{ platform: 'LinkedIn', enabled: true }],
  maxJobsPerSource: 10,
  maxApplicationsPerRun: 10,
  approvalMode: 'REVIEW_REQUIRED',
  autoApply: { minScore: 75, dailyCap: 25 },
  recencyDays: 7,
  resume: {
    generateCoverLetter: true,
    atsMaxIterations: 3,
    minimumKeywordCoverage: 70,
    generatePdf: true,
    generateDocx: false,
    deleteFilesAfterApplied: false,
  },
  browser: { chromePath: null, keepTabsOpen: false },
  claude: {
    cliPath: null,
    model: null,
    maxBudgetUsdPerCall: 1,
    maxTurnsBrowser: 40,
    timeoutSeconds: 600,
  },
  mockMode: false,
  setupCompleted: true,
  minimumMatchScore: 60,
  remote: { relayUrl: '', accountEmail: '', deviceId: null, deviceName: 'PC' },
  backend: { backendUrl: '', accountEmail: '', deviceId: null, deviceName: 'PC' },
  inboxCheckHours: 3,
  profileSync: { mode: 'OFF', nightlyHour: 2 },
  telegramChannels: [],
  targetCompanies: [],
  targeting: {
    enabled: false,
    homeCountry: 'IN',
    workRights: ['IN'],
    home: true,
    remoteAbroad: false,
    remoteRegions: [],
    remoteExpectedPayUsd: null,
    relocation: false,
    relocationCountries: [],
    shares: { remoteAbroad: 40, relocation: 35, home: 25 },
  },
  applyOnCompanySite: true,
};

describe('desktop shell', () => {
  it('has the side menu of the redesign: five groups, Agent and Settings at the bottom', async () => {
    renderApp('/');
    const nav = await screen.findByRole('navigation', { name: 'Offerpath' });
    for (const label of ['Today', 'Calendar']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    const groups: Record<string, string[]> = {
      Hunt: ['Review queue', 'Applications', 'Jobs', 'Job sites'],
      Interviews: ['Practice'],
      Learn: ['Learn', 'Review', 'Exercises', 'Path'],
      You: ['Progress', 'Portfolio'],
    };
    for (const [group, items] of Object.entries(groups)) {
      const g = within(nav).getByRole('group', { name: group });
      for (const label of items) {
        expect(within(g).getByRole('link', { name: label })).toBeInTheDocument();
      }
    }
    // The old names are gone, and one entry covers every way to practise an interview.
    for (const old of ['Recall', 'Interview practice', 'Interview prep', 'Live practice']) {
      expect(within(nav).queryByRole('link', { name: old })).toBeNull();
    }
    expect(screen.getByRole('link', { name: 'Agent' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ask Offerpath/ })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Today' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('lists each upcoming interview under Interviews with its readiness', async () => {
    const soon = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    renderApp(
      '/',
      {},
      {
        '/interview-preps': {
          preps: [
            {
              id: 'p1',
              company: 'Gravity',
              role: 'Full Stack Developer',
              scheduledAt: soon,
              progress: { answered: 18, total: 24, averageScore: 9.6 },
              technologies: [],
              lessons: [],
              mockInterviews: [],
            },
          ],
        },
      },
    );
    const group = await screen.findByRole('group', { name: 'Interviews' });
    await waitFor(() => {
      const row = within(group).getByRole('link', { name: /Gravity/ });
      expect(row).toHaveAttribute('href', '#/interview/p1');
      expect(row).toHaveTextContent('72%');
      expect(row).toHaveAttribute('title', 'Gravity: 72% ready');
    });
  });

  it('redirects classic Learn, Roadmap and the old Progress to their new pages', async () => {
    const app = renderApp('/roadmap');
    await waitFor(() => expect(app.history.location.pathname).toBe('/learn/path'));
    app.history.push('/learn/progress');
    await waitFor(() => expect(app.history.location.pathname).toBe('/progress'));
    app.history.push('/learn-classic');
    await waitFor(() => expect(app.history.location.pathname).toBe('/learn'));
    app.history.push('/learn-classic/t-react');
    await waitFor(() => expect(app.history.location.pathname).toBe('/learn'));
    app.history.push('/concept/c1');
    await waitFor(() => expect(app.history.location.pathname).toBe('/learn'));
    app.history.push('/recall');
    await waitFor(() => expect(app.history.location.pathname).toBe('/review'));
    // An interview's Learn track is its workspace's Learn first tab.
    app.history.push('/learn/track/p1');
    await waitFor(() => expect(app.history.location.pathname).toBe('/interview/p1/learn'));
  });

  it("adds the interview's Learn track to its readiness in the side menu", async () => {
    const soon = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    // The SQL plugin's "Window functions" lesson (plugins/sql/lessons/05-windows).
    const windows = [
      'window-basics',
      'ranking',
      'second-highest',
      'top-n-per-group',
      'running-totals',
      'lag-lead',
    ].map((id) => ({ key: `windows/${id}` }));
    renderApp(
      '/',
      {},
      {
        '/interview-preps': {
          preps: [
            {
              id: 'p1',
              company: 'Gravity',
              role: 'Full Stack Developer',
              scheduledAt: soon,
              technologies: [],
              lessons: [
                {
                  id: 'l1',
                  order: 0,
                  topic: 'Window functions',
                  status: 'PENDING',
                  learnedAt: null,
                },
              ],
              progress: { answered: 18, total: 24, averageScore: 9.6 },
            },
          ],
        },
        // Every step of the track's one lesson passed: the track is 100%.
        '/playgrounds/summary': {
          goalMinutes: 20,
          today: { date: '2026-10-16', minutes: 0, steps: 0, goalMet: false },
          streak: { current: 0, freeDaysLeft: 1, metToday: false },
          days: [],
          installed: null,
          review: [],
          progress: windows.map((s) => ({
            pluginId: 'sql',
            stepId: s.key,
            status: 'PASSED',
            contentHash: 'x',
            attempts: 0,
            hintsUsed: 0,
            solutionSeen: false,
            seconds: 60,
            firstPassedAt: '2026-10-15T10:00:00.000Z',
            lastAt: '2026-10-15T10:00:00.000Z',
          })),
        },
      },
    );
    const group = await screen.findByRole('group', { name: 'Interviews' });
    // Questions 72%, track 100%: half each.
    await waitFor(() =>
      expect(within(group).getByRole('link', { name: /Gravity/ })).toHaveAttribute(
        'title',
        'Gravity: 86% ready',
      ),
    );
  });

  it('redirects the renamed pages, keeping the query', async () => {
    const app = renderApp('/recall');
    await waitFor(() => expect(app.history.location.pathname).toBe('/review'));
    expect(await screen.findByRole('heading', { name: 'Review' })).toBeInTheDocument();
    app.history.push('/practice');
    await waitFor(() => expect(app.history.location.pathname).toBe('/exercises'));
    app.history.push('/interview-practice?prepId=p1');
    await waitFor(() => expect(app.history.location.pathname).toBe('/interviews/practice'));
    expect(app.history.location.search).toContain('prepId=p1');
  });

  it("sends an old prep page to the interview's workspace, keeping the query", async () => {
    const app = renderApp('/interview-prep/p1?from=calendar');
    await waitFor(() => expect(app.history.location.pathname).toBe('/interview/p1'));
    expect(app.history.location.search).toContain('from=calendar');
    // The prep list and the new-prep form keep their addresses.
    app.history.push('/interview-prep/new');
    await waitFor(() => expect(app.history.location.pathname).toBe('/interview-prep/new'));
    // A tab has its own address.
    app.history.push('/interview/p1/questions');
    await waitFor(() => expect(app.history.location.pathname).toBe('/interview/p1/questions'));
  });

  it('opens the Practice hub under Interviews, and sends the old entry points there', async () => {
    const hub = renderApp('/interviews/practice?prepId=p1');
    expect(await screen.findByRole('heading', { name: 'Practise speaking' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
    hub.history.push('/practice-call');
    await waitFor(() => expect(hub.history.location.pathname).toBe('/interviews/practice'));
    expect(hub.history.location.search).toContain('with=call');
    expect(await screen.findByRole('button', { name: /A WhatsApp or Teams call/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    hub.history.push('/live-practice');
    await waitFor(() => expect(hub.history.location.search).toContain('with=room'));
  });

  it('keeps a call, a session and a mock interview at their own addresses', async () => {
    const { history } = renderApp('/practice-call/c1');
    await waitFor(() => expect(history.location.pathname).toBe('/practice-call/c1'));
    history.push('/live-practice/voice');
    await waitFor(() => expect(history.location.pathname).toBe('/live-practice/voice'));
    history.push('/mock-interview/m1');
    await waitFor(() => expect(history.location.pathname).toBe('/mock-interview/m1'));
  });

  it('opens on Today, the daily plan, with the local agent beside it', async () => {
    renderApp('/');
    // The heading says the day's fact; Start my day plays the plan.
    expect(await screen.findByRole('heading', { name: '1 thing to do today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start my day' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Morning reminder time' })).toHaveValue('08:30');
    expect(screen.getByText('Agent on this desktop')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a job hunt' })).toBeInTheDocument();
  });

  it('shows the learning pages from @offerpath/learn', async () => {
    const user = userEvent.setup();
    const { learnRequest } = renderApp('/');
    await user.click(await screen.findByRole('link', { name: 'Review' }));
    expect(await screen.findByRole('heading', { name: 'Review' })).toBeInTheDocument();
    expect(await screen.findByText('Nothing due for review')).toBeInTheDocument();
    expect(learnRequest).toHaveBeenCalledWith('/review/queue', undefined);
  });

  it('asks to sign in before the learning pages, and links to Settings → Account', async () => {
    renderApp('/roadmap', { get_sync_status: syncStatus(false) });
    expect(await screen.findByText('Sign in to your Offerpath account')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Settings → Account' })).toHaveAttribute(
      'href',
      '#/settings?tab=backend',
    );
  });

  it('gives editors the whole content area', async () => {
    renderApp('/exercise/e1', {}, { '/exercises/e1': null });
    await waitFor(() => expect(document.querySelector('main.app-content')).toHaveClass('no-pad'));
  });

  it('opens the review queue: one card at a time, worked by keys', async () => {
    const { invoke } = renderApp('/review-queue', { list_applications: [] });
    expect(await screen.findByRole('heading', { name: 'Review queue' })).toBeInTheDocument();
    expect(await screen.findByText('Nothing waits for you')).toBeInTheDocument();
    expect(screen.getByText(/approve · edit · reject/)).toBeInTheDocument();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_applications', undefined));
  });

  it('renders the hunt pages through the client', async () => {
    const user = userEvent.setup();
    const { invoke } = renderApp('/');
    await user.click(await screen.findByRole('link', { name: 'Jobs' }));
    expect(await screen.findByRole('heading', { name: 'Jobs' })).toBeInTheDocument();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_jobs', undefined));
    expect(screen.getByRole('link', { name: 'Jobs' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the first-run screen, which says the desktop is the AI and stays in the tray', async () => {
    const { history } = renderApp('/', {
      get_setup_status: setupStatus(false),
      get_legacy_import: null,
    });
    await waitFor(() => expect(history.location.pathname).toBe('/setup'));
    expect(await screen.findByText('This desktop is your AI.')).toBeInTheDocument();
    expect(screen.getByText(/hides Offerpath to the system tray/)).toBeInTheDocument();
  });

  it('opens the command palette with Ctrl+K and jumps to a page', async () => {
    const user = userEvent.setup();
    const { history } = renderApp('/');
    await screen.findByRole('heading', { name: '1 thing to do today' });
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('combobox', { name: 'Search pages and actions' });
    await user.type(input, 'job sites');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(history.location.pathname).toBe('/job-sites'));
    expect(screen.getByText('Job sites', { selector: '.app-crumb' })).toBeInTheDocument();
  });

  it('the palette offers to ask Offerpath about what was typed, in the Ask panel', async () => {
    const user = userEvent.setup();
    const { learnRequest } = renderApp('/', {}, { '/assistant/messages': { messages: [] } });
    await screen.findByRole('heading', { name: '1 thing to do today' });
    await user.keyboard('{Control>}k{/Control}');
    await user.type(
      await screen.findByRole('combobox', { name: 'Search pages and actions' }),
      'what is jitter',
    );
    await user.click(screen.getByRole('option', { name: /Ask Offerpath about “what is jitter”/ }));
    expect(await screen.findByRole('complementary', { name: 'Ask Offerpath' })).toBeInTheDocument();
    await waitFor(() =>
      expect(learnRequest).toHaveBeenCalledWith(
        '/assistant/messages',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ message: 'what is jitter', confirm: true }),
        }),
      ),
    );
  });

  it('opens Ask Offerpath beside the page from the side menu and with Ctrl+J', async () => {
    const user = userEvent.setup();
    renderApp('/', {}, { '/assistant/messages': { messages: [] } });
    await screen.findByRole('heading', { name: '1 thing to do today' });
    await user.click(screen.getByRole('button', { name: /Ask Offerpath/ }));
    expect(await screen.findByRole('complementary', { name: 'Ask Offerpath' })).toBeInTheDocument();
    expect(document.documentElement.dataset.assistant).toBe('open');
    await user.keyboard('{Control>}j{/Control}');
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: 'Ask Offerpath' })).toBeNull(),
    );
  });

  it('shows what the agent is doing in the top bar pill, with its queue', async () => {
    renderApp('/', {
      get_agent_status: agentStatus({
        state: 'APPLYING',
        currentActivity: 'Filling the Acme form',
        progress: 40,
        queued: 2,
      }),
    });
    const pill = await screen.findByTitle('Agent: Applying · Filling the Acme form · 40%');
    expect(pill).toHaveTextContent('· 2 queued');
    expect(screen.getByRole('button', { name: 'Pause the agent' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop the agent' })).toBeInTheDocument();
    expect(screen.getByText('Claude ready')).toBeInTheDocument();
  });

  it('Settings is one page of sections with a search, auto-apply marked Desktop only', async () => {
    const user = userEvent.setup();
    renderApp('/settings', { get_settings: SETTINGS });
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    for (const name of ['Appearance', 'Account', 'Job sources', 'Hunt and auto-apply', 'Logs']) {
      expect(screen.getByRole('heading', { name, level: 2 })).toBeInTheDocument();
    }
    expect(screen.queryByRole('tablist')).toBeNull();
    const hunt = screen.getByRole('region', { name: 'Hunt and auto-apply' });
    expect(within(hunt).getByText('Desktop only')).toBeInTheDocument();
    expect(
      within(hunt).getByRole('switch', { name: /Auto-apply to strong matches/ }),
    ).toBeEnabled();

    await user.type(screen.getByRole('searchbox'), 'daily cap');
    expect(screen.queryByRole('heading', { name: 'Appearance', level: 2 })).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Hunt and auto-apply', level: 2 }),
    ).toBeInTheDocument();
  });

  it('Settings → Appearance switches to light and to large text', async () => {
    const user = userEvent.setup();
    renderApp('/settings?tab=appearance', { get_settings: SETTINGS });
    const appearance = await screen.findByRole('region', { name: 'Appearance' });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(within(appearance).getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(within(appearance).getByRole('radio', { name: 'Match Windows' })).toBeInTheDocument();
    await user.click(within(appearance).getByRole('radio', { name: 'Large text' }));
    expect(document.documentElement).toHaveAttribute('data-text', 'large');
    await user.click(within(appearance).getByRole('radio', { name: 'Dark' }));
    await user.click(within(appearance).getByRole('radio', { name: 'Normal text' }));
  });
});

describe('outside Tauri', () => {
  it('explains that Offerpath runs as a desktop app', () => {
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);
    expect(screen.getByText('Offerpath runs as a desktop app')).toBeInTheDocument();
  });
});

describe('the desktop learning client', () => {
  it('calls the API through learn_api_request and passes problem details through', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce({ status: 200, body: { ok: 1 } })
      .mockResolvedValueOnce({
        status: 503,
        body: { type: 'urn:offerpath:error:ai-unavailable', title: 'AI unavailable', status: 503 },
      })
      .mockRejectedValueOnce({ code: 'BACKEND_NOT_CONFIGURED', message: 'not configured' });
    const client = tauriLearnClient(call);

    await expect(client.request('/today')).resolves.toEqual({ ok: 1 });
    expect(call).toHaveBeenCalledWith('learn_api_request', {
      method: 'GET',
      path: '/today',
      body: null,
      idempotencyKey: null,
    });
    await expect(client.request('/ai/hint', { method: 'POST' })).rejects.toMatchObject({
      kind: 'ai-unavailable',
      status: 503,
    });
    await expect(client.request('/today')).rejects.toMatchObject({ kind: 'not-signed-in' });
  });

  it('downloads the speaker model as raw bytes through learn_api_download', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const call = vi
      .fn()
      .mockResolvedValueOnce(bytes)
      .mockRejectedValueOnce({ message: 'Server error' });
    const client = tauriLearnClient(call);
    const got = await client.download?.('/downloads/speaker-model/file');
    expect(new Uint8Array(got ?? new ArrayBuffer(0))).toEqual(new Uint8Array([1, 2, 3]));
    expect(call).toHaveBeenCalledWith('learn_api_download', {
      path: '/downloads/speaker-model/file',
    });
    await expect(client.download?.('/downloads/speaker-model/file')).rejects.toMatchObject({
      status: 0,
    });
  });

  it("runs Learn's Node plugins through the playground_* commands, with install progress", async () => {
    const channel = { onmessage: (_p: unknown) => undefined as void };
    const call = vi.fn(async (command: string) => {
      if (command === 'playground_install') {
        channel.onmessage({ stage: 'download', done: 5, total: 10 });
        return { pluginId: 'rest', version: '1.0.0' };
      }
      if (command === 'playground_run') throw { code: 'PLAYGROUND', message: 'Not installed' };
      return undefined;
    });
    const host = tauriPlaygrounds(call, () => channel as never);
    const seen: unknown[] = [];
    await host.install(
      { pluginId: 'rest', version: '1.0.0', files: { 'plugin.json': '{}' }, pack: null },
      (p) => seen.push(p),
    );
    expect(seen).toEqual([{ stage: 'download', done: 5, total: 10 }]);
    expect(call).toHaveBeenCalledWith(
      'playground_install',
      expect.objectContaining({ pluginId: 'rest', onProgress: channel }),
    );
    await expect(host.run('rest', { id: 's' }, 'code')).rejects.toThrow('Not installed');
    await host.remove('rest');
    expect(call).toHaveBeenCalledWith('playground_remove', { pluginId: 'rest' });
  });

  it('captures a practice call through practice_call_start, side by side', async () => {
    const channel = { onmessage: (_data: unknown) => undefined as void };
    const call = vi.fn(async (command: string) =>
      command === 'practice_call_support' ? { supported: true, reason: null } : undefined,
    );
    const audio = tauriCallAudio(call, () => channel as never);
    await expect(audio.supported()).resolves.toEqual({ supported: true, reason: null });
    const heard: [string, number[]][] = [];
    await audio.start((side, pcm) => heard.push([side, [...pcm]]));
    expect(call).toHaveBeenCalledWith('practice_call_start', { channel });
    channel.onmessage(new Uint8Array([0, 1, 2]).buffer);
    channel.onmessage(new Uint8Array([1, 3, 4]).buffer);
    channel.onmessage(new Uint8Array([7, 3, 4]).buffer);
    expect(heard).toEqual([
      ['friend', [1, 2]],
      ['you', [3, 4]],
    ]);
    await audio.stop();
    expect(call).toHaveBeenCalledWith('practice_call_stop', {});
  });

  it("says why when the desktop can't capture a call", async () => {
    const call = vi.fn(async (command: string) => {
      if (command === 'practice_call_support') {
        return { supported: false, reason: 'Practice call needs Windows for now.' };
      }
      throw 'No microphone was found.';
    });
    const audio = tauriCallAudio(call, () => ({ onmessage: null }) as never);
    await expect(audio.supported()).resolves.toEqual({
      supported: false,
      reason: 'Practice call needs Windows for now.',
    });
    await expect(audio.start(() => undefined)).rejects.toThrow('No microphone was found.');
  });
});
