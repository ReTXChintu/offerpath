import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { storeSession } from './session';

vi.mock('@monaco-editor/react', () => ({
  default: () => null,
  loader: { config: () => undefined },
}));

const BASE = '/api/v1';

function json(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const TODAY = {
  date: '2026-10-16',
  startedAt: null,
  streak: 2,
  goal: null,
  learning: {
    id: 'r1',
    date: '2026-10-16T00:00:00.000Z',
    totalMinutes: 30,
    completedMinutes: 0,
    recallDue: 0,
    carriedCount: 0,
    items: [],
  },
  hunt: { todos: [], approvals: 0, questions: 0 },
  interviews: [],
  skillGaps: [],
  desktopOnline: false,
};

const READY = {
  application: {
    id: 'a1',
    jobId: 'j1',
    status: 'READY_FOR_REVIEW',
    pendingQuestions: [],
    updatedAt: '2026-10-16T08:00:00Z',
  },
  job: { id: 'j1', title: 'Frontend engineer', company: 'Acme' },
  analysis: null,
};

type Route = (path: string, init?: RequestInit) => Response | undefined;

function fetchFor(route: Route) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.startsWith(BASE) ? url.slice(BASE.length) : url;
    const answer = route(path, init);
    if (answer) return answer;
    if (path === '/onboarding/status') {
      return json(200, {
        completed: true,
        technologyCount: 1,
        awaitingContent: false,
        hasRoadmap: true,
      });
    }
    if (path === '/today') return json(200, TODAY);
    if (path === '/desktop/status') return json(200, { online: false, desktop: null });
    if (path === '/applications') return json(200, [READY]);
    if (path === '/recall/due') return json(200, []);
    return json(404, { type: 'urn:offerpath:error:not-found', title: 'Not found', status: 404 });
  });
}

function signedIn() {
  storeSession({
    email: 'me@example.com',
    userId: 'u1',
    accessToken: 'access',
    refreshToken: 'refresh-token-long-enough',
  });
}

function renderApp(path: string, route: Route = () => undefined) {
  const fetchImpl = fetchFor(route);
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App baseUrl={BASE} fetchImpl={fetchImpl} history={history} />);
  return { fetchImpl, history };
}

describe('signing in', () => {
  it('has a password field with a show/hide eye button', async () => {
    const user = userEvent.setup();
    renderApp('/');
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    const password = screen.getByLabelText(/^Password/);
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('signs in and opens Today', async () => {
    const user = userEvent.setup();
    const { fetchImpl } = renderApp('/', (path) =>
      path === '/auth/login'
        ? json(200, { userId: 'u1', accessToken: 'a', refreshToken: 'r', expiresInSeconds: 900 })
        : undefined,
    );
    await user.type(screen.getByLabelText(/^Email/), 'me@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument();
    const login = fetchImpl.mock.calls.find(([url]) => url === `${BASE}/auth/login`)!;
    expect(JSON.parse(String(login[1]?.body))).toEqual({
      email: 'me@example.com',
      password: 'correct horse',
    });
  });

  it('creates an account with a name', async () => {
    const user = userEvent.setup();
    const { fetchImpl } = renderApp('/', (path) =>
      path === '/auth/register'
        ? json(201, { userId: 'u2', accessToken: 'a', refreshToken: 'r', expiresInSeconds: 900 })
        : undefined,
    );
    await user.click(screen.getByRole('radio', { name: 'Create account' }));
    await user.type(screen.getByLabelText('Your name'), 'Alex');
    await user.type(screen.getByLabelText(/^Email/), 'new@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'longenough');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByRole('heading', { name: 'Today' });
    const register = fetchImpl.mock.calls.find(([url]) => url === `${BASE}/auth/register`)!;
    expect(JSON.parse(String(register[1]?.body))).toMatchObject({ displayName: 'Alex' });
  });

  it('shows why a sign-in failed', async () => {
    const user = userEvent.setup();
    renderApp('/', (path) =>
      path === '/auth/login'
        ? json(401, {
            type: 'urn:offerpath:error:invalid-credentials',
            title: 'Invalid credentials',
            status: 401,
            detail: 'Wrong email or password.',
          })
        : undefined,
    );
    await user.type(screen.getByLabelText(/^Email/), 'me@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Wrong email or password.')).toBeInTheDocument();
  });
});

describe('the signed-in web app', () => {
  it("has the top menu of the redesign, with each place's pages under it", async () => {
    signedIn();
    renderApp('/learn');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    for (const label of ['Today', 'Learn', 'Interviews', 'Hunt remote', 'Calendar', 'Portfolio']) {
      expect(within(nav).getByRole('link', { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('link', { name: 'Learn' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const learn = screen.getByRole('navigation', { name: 'Learn' });
    for (const label of ['Learn', 'Review', 'Exercises', 'Path', 'Progress']) {
      expect(within(learn).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByRole('link', { name: 'Recall' })).toBeNull();
    expect(screen.getByRole('button', { name: /Ask/ })).toBeInTheDocument();
    expect(await screen.findByText('Desktop offline')).toBeInTheDocument();
  });

  it('redirects classic Learn, Roadmap and the old Progress to their new pages', async () => {
    signedIn();
    const { history } = renderApp('/roadmap');
    await waitFor(() => expect(history.location.pathname).toBe('/learn/path'));
    history.push('/learn/progress');
    await waitFor(() => expect(history.location.pathname).toBe('/progress'));
    history.push('/learn-classic');
    await waitFor(() => expect(history.location.pathname).toBe('/learn'));
    history.push('/learn-classic/t-react');
    await waitFor(() => expect(history.location.pathname).toBe('/learn'));
    history.push('/concept/c1');
    await waitFor(() => expect(history.location.pathname).toBe('/learn'));
    history.push('/recall');
    await waitFor(() => expect(history.location.pathname).toBe('/review'));
    // An interview's Learn track is its workspace's Learn first tab.
    history.push('/learn/track/p1');
    await waitFor(() => expect(history.location.pathname).toBe('/interview/p1/learn'));
  });

  it('redirects the renamed pages, keeping the query', async () => {
    signedIn();
    const { history } = renderApp('/recall');
    await waitFor(() => expect(history.location.pathname).toBe('/review'));
    expect(await screen.findByRole('heading', { name: 'Review' })).toBeInTheDocument();
    history.push('/practice');
    await waitFor(() => expect(history.location.pathname).toBe('/exercises'));
    history.push('/hunt');
    await waitFor(() => expect(history.location.pathname).toBe('/review-queue'));
    history.push('/interview-practice?prepId=p1');
    await waitFor(() => expect(history.location.pathname).toBe('/interviews/practice'));
    expect(history.location.search).toContain('prepId=p1');
  });

  it("sends an old prep page to the interview's workspace, under Interviews", async () => {
    signedIn();
    const { history } = renderApp('/interview-prep/p1?from=email');
    await waitFor(() => expect(history.location.pathname).toBe('/interview/p1'));
    expect(history.location.search).toContain('from=email');
    const menu = await screen.findByRole('navigation', { name: 'Interviews' });
    expect(within(menu).getByRole('link', { name: 'Interviews' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    history.push('/interview/p1/cheat-sheet');
    await waitFor(() => expect(history.location.pathname).toBe('/interview/p1/cheat-sheet'));
  });

  it('has one Practice page under Interviews, and sends the old ones to it', async () => {
    signedIn();
    const { history } = renderApp('/practice-call?prepId=p1');
    await waitFor(() => expect(history.location.pathname).toBe('/interviews/practice'));
    expect(history.location.search).toContain('with=call');
    expect(history.location.search).toContain('prepId=p1');
    expect(await screen.findByRole('heading', { name: 'Practise speaking' })).toBeInTheDocument();
    const interviews = screen.getByRole('navigation', { name: 'Interviews' });
    expect(within(interviews).getByRole('link', { name: 'Practice' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Live practice' })).toBeNull();
    history.push('/live-practice');
    await waitFor(() => expect(history.location.search).toContain('with=room'));
  });

  it('says the desktop is offline in a strip under the menu: what works and what waits', async () => {
    signedIn();
    renderApp('/');
    expect(await screen.findByText('Your desktop is offline.')).toBeInTheDocument();
    expect(screen.getByText(/Learning, review and approvals work here/)).toBeInTheDocument();
  });

  it('lists what waits for the desktop from the strip, and cancels one', async () => {
    signedIn();
    const user = userEvent.setup();
    let items = [
      {
        kind: 'prep',
        id: 'p1',
        title: 'Write the interview prep for Gravity',
        since: '2026-10-16T05:00:00Z',
        link: { page: 'interview-prep', id: 'p1' },
      },
    ];
    const { fetchImpl } = renderApp('/learn', (path, init) => {
      if (path === '/desktop/waiting/prep/p1/cancel' && init?.method === 'POST') {
        items = [];
        return json(200, { desktopOnline: false, items });
      }
      if (path === '/desktop/waiting') return json(200, { desktopOnline: false, items });
      return undefined;
    });
    await user.click(await screen.findByRole('button', { name: '1 task waiting' }));
    const dialog = await screen.findByRole('dialog', { name: 'Waiting for your desktop' });
    expect(within(dialog).getByText('Write the interview prep for Gravity')).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: 'Cancel: Write the interview prep for Gravity' }),
    );
    await waitFor(() =>
      expect(
        fetchImpl.mock.calls.some(([url]) => url === `${BASE}/desktop/waiting/prep/p1/cancel`),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '1 task waiting' })).toBeNull(),
    );
  });

  it('shows auto-apply rules view only on the review queue', async () => {
    signedIn();
    renderApp('/review-queue', (path, init) => {
      if (path !== '/desktop/request') return undefined;
      const body = JSON.parse(String(init?.body)) as { type: string };
      if (body.type === 'get_agent_status') {
        return json(200, {
          data: {
            state: 'IDLE',
            paused: false,
            queued: 0,
            autoApply: { on: true, minScore: 75, dailyCap: 25 },
          },
        });
      }
      return undefined;
    });
    const rules = (
      await screen.findByRole('heading', { name: 'Auto-apply rules · view only' })
    ).closest('section')!;
    expect(
      await within(rules).findByText(/matches of 75 or more are approved by your desktop/),
    ).toBeInTheDocument();
    expect(within(rules).getByText('Change them in the desktop app')).toBeInTheDocument();
    expect(within(rules).queryByRole('switch')).toBeNull();
    expect(within(rules).queryByRole('button')).toBeNull();
  });

  it('hides the job actions the web cannot do, instead of failing', async () => {
    signedIn();
    renderApp('/jobs/j1', (path) => {
      if (path === '/jobs')
        return json(200, {
          jobs: [
            {
              id: 'j1',
              title: 'Frontend engineer',
              company: 'Acme',
              url: 'https://example.com/j1',
              status: 'NEW',
              saved: false,
              skills: [],
              requirements: [],
              responsibilities: [],
              sources: [],
              description: 'A job',
            },
          ],
        });
      if (path.startsWith('/data/')) return json(200, { documents: [] });
      return undefined;
    });
    expect(await screen.findByRole('button', { name: 'Open Original Job' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analyze' })).toBeNull();
    expect(screen.getByText('Desktop only')).toBeInTheDocument();
  });

  it('says plainly when a page needs the desktop app', async () => {
    signedIn();
    renderApp('/job-sites');
    expect(await screen.findByRole('heading', { name: 'Job sites' })).toBeInTheDocument();
    expect(screen.getByText('Open in the desktop app')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get the desktop app' })).toBeInTheDocument();
  });

  it('Settings: one page of sections; auto-apply is shown as Desktop only, not editable', async () => {
    signedIn();
    const user = userEvent.setup();
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    const hunt = screen.getByRole('region', { name: 'Hunt and auto-apply' });
    expect(within(hunt).getByText('Desktop only')).toBeInTheDocument();
    expect(within(hunt).getByText('Change this in the desktop app')).toBeInTheDocument();
    expect(within(hunt).queryByRole('switch')).toBeNull();
    expect(within(hunt).queryByRole('spinbutton')).toBeNull();
    const appearance = screen.getByRole('region', { name: 'Appearance' });
    await user.click(within(appearance).getByRole('radio', { name: 'Large text' }));
    expect(document.documentElement).toHaveAttribute('data-text', 'large');
    await user.click(within(appearance).getByRole('radio', { name: 'Normal text' }));
  });

  it('shows the review queue and approves through the desktop', async () => {
    signedIn();
    const user = userEvent.setup();
    const { fetchImpl } = renderApp('/review-queue', (path, init) => {
      if (path === '/applications/a1') return json(200, READY);
      if (path.startsWith('/data/')) return json(200, { documents: [] });
      if (path !== '/desktop/request') return undefined;
      const body = JSON.parse(String(init?.body)) as { type: string };
      if (body.type === 'approve_application') {
        return json(200, { data: { ...READY.application, status: 'APPROVED' } });
      }
      return json(503, { error: { code: 'DESKTOP_OFFLINE', message: 'offline' } });
    });
    expect(await screen.findByRole('heading', { name: 'Review queue' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Frontend engineer' })).toBeInTheDocument();
    // What only the desktop does says so here.
    expect(screen.getByText('Auto-apply rules · view only')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Approve and apply/ }));
    await waitFor(
      () => {
        const sent = fetchImpl.mock.calls
          .filter(([url]) => url === `${BASE}/desktop/request`)
          .map(([, init]) => JSON.parse(String(init?.body)));
        expect(sent).toContainEqual({
          type: 'approve_application',
          payload: { id: 'a1', applyNow: true },
        });
      },
      { timeout: 8000 },
    );
  }, 15000);

  it('keeps the card when the desktop is offline and says why', async () => {
    signedIn();
    const user = userEvent.setup();
    renderApp('/review-queue', (path) => {
      if (path === '/applications/a1') return json(200, READY);
      if (path.startsWith('/data/')) return json(200, { documents: [] });
      if (path === '/desktop/request') {
        return json(503, { error: { code: 'DESKTOP_OFFLINE', message: 'offline' } });
      }
      return undefined;
    });
    await screen.findByRole('heading', { name: 'Frontend engineer' });
    await user.click(within(screen.getByRole('article')).getByRole('button', { name: /Reject/ }));
    expect(
      (await screen.findAllByText(/Your desktop is offline/, undefined, { timeout: 8000 })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Frontend engineer' })).toBeInTheDocument();
  }, 15000);

  it('starts a job hunt on the desktop and explains when it is offline', async () => {
    signedIn();
    const user = userEvent.setup();
    const { fetchImpl } = renderApp('/review-queue', (path, init) => {
      if (path !== '/desktop/request') return undefined;
      const body = JSON.parse(String(init?.body)) as { type: string };
      if (body.type === 'get_agent_status') {
        return json(503, { error: { code: 'DESKTOP_OFFLINE', message: 'offline' } });
      }
      return json(503, { error: { code: 'DESKTOP_OFFLINE', message: 'offline' } });
    });
    await user.click(await screen.findByRole('button', { name: 'Company careers' }));
    await waitFor(() => {
      const sent = fetchImpl.mock.calls
        .filter(([url]) => url === `${BASE}/desktop/request`)
        .map(([, init]) => JSON.parse(String(init?.body)));
      expect(sent).toContainEqual({
        type: 'start_job_hunt',
        payload: { sources: ['Company careers'] },
      });
    });
    expect((await screen.findAllByText(/Your desktop is offline/)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Open Offerpath on your computer/)).toBeInTheDocument();
  });

  it('lists devices and signs one out', async () => {
    signedIn();
    const user = userEvent.setup();
    const { fetchImpl } = renderApp('/settings?tab=devices', (path, init) => {
      if (path === '/devices') {
        return json(200, {
          devices: [
            {
              id: 'd1',
              name: 'Home PC',
              kind: 'desktop',
              platform: 'windows',
              createdAt: '2026-10-01T00:00:00Z',
              lastSeenAt: null,
              online: true,
            },
          ],
        });
      }
      if (path === '/devices/d1' && init?.method === 'DELETE')
        return new Response(null, { status: 204 });
      return undefined;
    });
    const row = (await screen.findByText('Home PC')).closest('.today-row') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Sign out' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await waitFor(() =>
      expect(fetchImpl).toHaveBeenCalledWith(
        `${BASE}/devices/d1`,
        expect.objectContaining({ method: 'DELETE' }),
      ),
    );
  });

  it('offers the downloads from the API', async () => {
    signedIn();
    renderApp('/settings?tab=downloads', (path) =>
      path === '/downloads'
        ? json(200, {
            windows: {
              fileName: 'Offerpath_0.1.0_x64-setup.exe',
              version: '0.1.0',
              build: null,
              sizeBytes: 5_000_000,
              updatedAt: '2026-10-16T00:00:00Z',
              url: '/api/v1/downloads/windows',
            },
            android: null,
          })
        : undefined,
    );
    const link = await screen.findByRole('link', { name: 'Download' });
    expect(link.getAttribute('href')).toMatch(/\/api\/v1\/downloads\/windows$/);
    expect(screen.getByText('Not published yet')).toBeInTheDocument();
  });

  it('signs out back to the sign-in page', async () => {
    signedIn();
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByRole('heading', { name: 'Today' });
    await user.click(screen.getByRole('button', { name: 'Account and settings' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
