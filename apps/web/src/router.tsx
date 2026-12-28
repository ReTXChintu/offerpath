import {
  ApplicationReviewPage,
  ApplicationsPage,
  CompanyScanPage,
  JobDetailPage,
  JobsPage,
} from '@offerpath/hunt';
import {
  CalendarPage,
  DesktopWaitingPanel,
  ChallengeWorkspace,
  ExerciseWorkspace,
  InterviewGuide,
  InterviewPrepList,
  InterviewSession,
  hubSearch,
  LearnHome,
  LearnPluginPage,
  LearnPathPage,
  LearnPluginsPage,
  LearnStepPage,
  LivePracticeSession,
  PRACTICE_REDIRECTS,
  PracticeCallPage,
  PracticeHub,
  MissionRedirect,
  MockInterviewPage,
  Onboarding,
  PracticePage,
  PracticeRoomList,
  PracticeRoomPage,
  PrepCreate,
  InterviewWorkspace,
  ProjectWorkspace,
  ReviewPage,
  TodayPage,
  VoiceSetupPage,
} from '@offerpath/learn';
import { PortfolioPage, parsePortfolioTab } from '@offerpath/portfolio';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
  type RouterHistory,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { DesktopOnlyPage } from './pages/DesktopOnly';
import { NeedsYouPage } from './pages/NeedsYou';
import { WebProgress } from './pages/Progress';
import { SettingsPage } from './pages/Settings';
import { DESKTOP_ONLY, RENAMED } from './shell/nav';
import { Shell } from './shell/Shell';

const rootRoute = createRootRoute({ component: Shell });

const page = (path: string, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

/** A page that takes one route param as a prop of the same name. */
function withParam(name: string, render: (value: string) => ReactNode) {
  return function ParamRoute() {
    const params = useParams({ strict: false }) as Record<string, string | undefined>;
    return <>{render(params[name] ?? '')}</>;
  };
}

function CompanyScanWebRoute() {
  const { scanId } = useParams({ strict: false }) as { scanId?: string };
  const navigate = useNavigate();
  return (
    <CompanyScanPage
      key={scanId ?? 'new'}
      scanId={scanId}
      onOpenPlugin={(pluginId) => void navigate({ to: `/learn/${encodeURIComponent(pluginId)}` })}
    />
  );
}

/** An old entry point that now opens the Practice hub with its choice made. */
const toHub = (path: string) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: ({ search }) => {
      throw redirect({
        to: '/interviews/practice',
        search: hubSearch(PRACTICE_REDIRECTS[path]!, search as Record<string, unknown>),
        replace: true,
      });
    },
  });

/**
 * A renamed page's old path (change 9: Practice → Exercises, Recall →
 * Review, Interview practice → Interviews → Practice, Needs you → Review
 * queue): it redirects, keeping the query, so old links still work.
 */
const renamed = (from: string) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: from,
    beforeLoad: ({ search }) => {
      throw redirect({ to: RENAMED[from]!, search: search as never, replace: true });
    },
  });

/** A classic Learn page (a technology, a concept): it opens Learn now. */
const toLearn = (path: string) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    beforeLoad: () => {
      throw redirect({ to: '/learn', replace: true });
    },
  });

/** A desktop-only page's address on the web: says so and where it runs. */
const desktopOnly = (path: string) =>
  page(path, () => <DesktopOnlyPage {...DESKTOP_ONLY[path]!} />);

/**
 * Interviews → Practice: the Practice hub, with `?prepId=` and `?with=` from the
 * address. "Send a call link" switches on by itself once this app has the
 * practice room's route (`/practice-room`).
 */
function PracticeHubRoute() {
  const search = useSearch({ strict: false }) as {
    prepId?: unknown;
    with?: unknown;
    minutes?: unknown;
  };
  const router = useRouter();
  const practiceRoom = '/practice-room' in (router.routesByPath as Record<string, unknown>);
  return (
    <PracticeHub
      initialPrepId={typeof search.prepId === 'string' ? search.prepId : null}
      initialWith={typeof search.with === 'string' ? search.with : null}
      initialMinutes={
        typeof search.minutes === 'string' || typeof search.minutes === 'number'
          ? search.minutes
          : null
      }
      practiceRoom={practiceRoom}
    />
  );
}

/** One interview's workspace, on the tab its address names (`/interview/:id/:tab`). */
function WorkspaceRoute() {
  const { prepId, tab } = useParams({ strict: false }) as { prepId?: string; tab?: string };
  const router = useRouter();
  const practiceRoom = '/practice-room' in (router.routesByPath as Record<string, unknown>);
  return (
    <InterviewWorkspace
      key={prepId}
      prepId={prepId ?? ''}
      tab={tab ?? null}
      practiceRoom={practiceRoom}
    />
  );
}

/** The old prep page's address: the interview's workspace now (keeping the query). */
const oldPrepPage = createRoute({
  getParentRoute: () => rootRoute,
  path: '/interview-prep/$prepId',
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/interview/$prepId',
      params: { prepId: (params as { prepId: string }).prepId },
      search: search as never,
      replace: true,
    });
  },
});

const routeTree = rootRoute.addChildren([
  // Today with what waits for the desktop beside Start my day (change 8).
  page('/', () => <TodayPage side={<DesktopWaitingPanel />} />),
  // The learning side: the same @offerpath/learn pages as the desktop.
  page('/calendar', CalendarPage),
  // Roadmap merged into Path (docs/surfaces.md).
  renamed('/roadmap'),
  // Learn: playground plugins and the interviews' Learn tracks (docs/learn.md).
  page('/learn', () => <LearnHome />),
  page('/learn/plugins', LearnPluginsPage),
  page('/learn/path', LearnPathPage),
  // Learn's progress is part of the one Progress page.
  renamed('/learn/progress'),
  // An interview's Learn track is the workspace's Learn first tab.
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/learn/track/$prepId',
    beforeLoad: ({ params }) => {
      throw redirect({
        to: '/interview/$prepId/$tab',
        params: { prepId: (params as { prepId: string }).prepId, tab: 'learn' },
        replace: true,
      });
    },
  }),
  page(
    '/learn/$pluginId',
    withParam('pluginId', (id) => <LearnPluginPage key={id} pluginId={id} />),
  ),
  page('/learn/$pluginId/$lessonId', LearnStepRoute),
  page('/learn/$pluginId/$lessonId/$stepId', LearnStepRoute),
  // Classic Learn is gone: plugin lessons and the Learn tracks cover it.
  renamed('/learn-classic'),
  toLearn('/learn-classic/$technologyId'),
  toLearn('/concept/$conceptId'),
  page('/exercises', PracticePage),
  renamed('/practice'),
  page(
    '/exercise/$exerciseId',
    withParam('exerciseId', (id) => <ExerciseWorkspace key={id} exerciseId={id} />),
  ),
  page(
    '/project/$exerciseId',
    withParam('exerciseId', (id) => <ProjectWorkspace key={id} exerciseId={id} />),
  ),
  page(
    '/challenge/$exerciseId',
    withParam('exerciseId', (id) => <ChallengeWorkspace key={id} exerciseId={id} />),
  ),
  page(
    '/mission/$missionId',
    // The old mission URL opens the mission's step in the missions plugin.
    withParam('missionId', (id) => <MissionRedirect key={id} missionId={id} />),
  ),
  // One Review queue for every mistake (docs/learn.md).
  page('/review', ReviewPage),
  renamed('/recall'),
  page('/interviews', InterviewGuide),
  page(
    '/interviews/$interviewId',
    withParam('interviewId', (id) => <InterviewSession key={id} interviewId={id} />),
  ),
  page('/interview-prep', InterviewPrepList),
  page('/interview-prep/new', PrepCreate),
  oldPrepPage,
  // One real interview's workspace (docs/interview-prep.md).
  page('/interview/$prepId', WorkspaceRoute),
  page('/interview/$prepId/$tab', WorkspaceRoute),
  // A prep's mock interview, by the interview's id (the phone's linkPage 'mock-interview').
  page(
    '/mock-interview/$interviewId',
    withParam('interviewId', (id) => <MockInterviewPage key={id} interviewId={id} />),
  ),
  // Interviews → Practice: every way to practise an interview (docs/mock-interview.md).
  page('/interviews/practice', PracticeHubRoute),
  renamed('/interview-practice'),
  // Live practice with a partner (docs/live-practice.md). Listening needs a
  // secure context: over plain http the pages explain that and still list,
  // restart and take typed questions. Its list is the hub's "In the same room".
  toHub('/live-practice'),
  page('/live-practice/voice', VoiceSetupPage),
  page(
    '/live-practice/$sessionId',
    withParam('sessionId', (id) => <LivePracticeSession key={id} sessionId={id} />),
  ),
  // Practice call (docs/practice-call.md): it listens on the desktop only;
  // here the past calls and their reviews (listed in the hub's Past practice).
  toHub('/practice-call'),
  page(
    '/practice-call/$callId',
    withParam('callId', (id) => <PracticeCallPage key={id} callId={id} />),
  ),
  // A practice room with a friend (docs/practice-room.md). The call needs a
  // secure context: over plain http the page says to use the desktop app or
  // the HTTPS address; the list, links and reviews work anywhere.
  page('/practice-room', PracticeRoomList),
  page(
    '/practice-room/$roomId',
    withParam('roomId', (id) => <PracticeRoomPage key={id} roomId={id} />),
  ),
  page('/progress', WebProgress),
  page('/onboarding', Onboarding),
  // The hunt, as a remote control for the desktop. Its first page is the
  // Review queue (it was "Needs you" at /hunt).
  page('/review-queue', NeedsYouPage),
  renamed('/hunt'),
  page('/applications', ApplicationsPage),
  page(
    '/applications/$applicationId',
    withParam('applicationId', (id) => (
      <ApplicationReviewPage key={id} applicationId={id} surface="web" />
    )),
  ),
  // Hunt → Company scan (docs/company-scan.md): results synced, actions ask the desktop.
  page('/company-scan', CompanyScanWebRoute),
  page('/company-scan/$scanId', CompanyScanWebRoute),
  page('/jobs', JobsPage),
  page(
    '/jobs/$jobId',
    withParam('jobId', (id) => <JobDetailPage key={id} jobId={id} />),
  ),
  // The portfolio site's content (docs/portfolio.md): one path per tab.
  page('/portfolio', () => <PortfolioPage />),
  page(
    '/portfolio/$tab',
    withParam('tab', (tab) => <PortfolioPage tab={parsePortfolioTab(tab)} />),
  ),
  page('/settings', SettingsPage),
  // The desktop's own pages: a clear "Open in the desktop app" here.
  ...Object.keys(DESKTOP_ONLY).map(desktopOnly),
]);

/** One Learn step; the page stays mounted between steps of a plugin (its runner stays warm). */
function LearnStepRoute() {
  const p = useParams({ strict: false }) as Record<string, string | undefined>;
  return (
    <LearnStepPage
      key={p.pluginId}
      pluginId={p.pluginId ?? ''}
      lessonId={p.lessonId ?? ''}
      stepId={p.stepId}
    />
  );
}

export function createAppRouter(history: RouterHistory = createBrowserHistory()) {
  return createRouter({ routeTree, history, defaultPreload: 'intent' });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
