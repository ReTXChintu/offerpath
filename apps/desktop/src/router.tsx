import {
  AboutPage,
  AgentPage,
  ApplicationsPage,
  CandidatePage,
  DashboardPage,
  JobSitesPage,
  JobsPage,
  ResumesPage,
  ReviewQueuePage,
} from '@offerpath/hunt';
import {
  CalendarPage,
  InterviewGuide,
  InterviewPrepList,
  hubSearch,
  LearnHome,
  LearnPathPage,
  LearnPluginsPage,
  Onboarding,
  PRACTICE_REDIRECTS,
  PracticePage,
  PracticeRoomList,
  PrepCreate,
  ReviewPage,
  VoiceSetupPage,
} from '@offerpath/learn';
import { PortfolioPage } from '@offerpath/portfolio';
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import type { ComponentType, ReactNode } from 'react';

import {
  ChallengeRoute,
  DesktopProgress,
  ExerciseRoute,
  InterviewPrepRoute,
  InterviewRoute,
  LearnPluginRoute,
  LearnStepRoute,
  LivePracticeRoute,
  PracticeCallRoute,
  MissionRoute,
  MockInterviewRoute,
  PracticeRoomRoute,
  ProjectRoute,
  RequireAccount,
} from './learn';
import { DesktopToday } from './pages/Today';
import { PortfolioTabRoute } from './portfolio';
import {
  ApplicationReviewRoute,
  CompanyScanRoute,
  JobDetailRoute,
  PracticeHubRoute,
  SettingsRoute,
  SetupRoute,
} from './routes';
import { RENAMED } from './shell/nav';
import { Shell } from './shell/Shell';

const rootRoute = createRootRoute({ component: Shell });

const page = (path: string, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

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
 * Review, Interview practice → Interviews → Practice): it redirects, keeping
 * the query (a prep, a choice), so old links and bookmarks still work.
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

/** A learning page: it needs this desktop signed in to an account. */
const learn = (path: string, Component: ComponentType) =>
  page(path, () => (
    <RequireAccount>
      <Component />
    </RequireAccount>
  ));

const routeTree = rootRoute.addChildren([
  page('/', DesktopToday),
  // Grow and Progress: @offerpath/learn's pages over the desktop's API client.
  learn('/calendar', CalendarPage),
  // Roadmap merged into Path (docs/surfaces.md).
  renamed('/roadmap'),
  // Learn: playground plugins and the interviews' Learn tracks (docs/learn.md).
  learn('/learn', LearnHome),
  learn('/learn/plugins', LearnPluginsPage),
  learn('/learn/path', LearnPathPage),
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
  learn('/learn/$pluginId', LearnPluginRoute),
  learn('/learn/$pluginId/$lessonId', LearnStepRoute),
  learn('/learn/$pluginId/$lessonId/$stepId', LearnStepRoute),
  // Classic Learn is gone: plugin lessons and the Learn tracks cover it.
  renamed('/learn-classic'),
  toLearn('/learn-classic/$technologyId'),
  toLearn('/concept/$conceptId'),
  learn('/exercises', PracticePage),
  renamed('/practice'),
  learn('/exercise/$exerciseId', ExerciseRoute),
  learn('/project/$exerciseId', ProjectRoute),
  learn('/challenge/$exerciseId', ChallengeRoute),
  // The old mission URL opens the mission's step in the missions plugin.
  page('/mission/$missionId', MissionRoute),
  // One Review queue for every mistake (docs/learn.md).
  learn('/review', ReviewPage),
  renamed('/recall'),
  learn('/interviews', InterviewGuide),
  learn('/interviews/$interviewId', InterviewRoute),
  learn('/interview-prep', InterviewPrepList),
  learn('/interview-prep/new', PrepCreate),
  oldPrepPage,
  // One real interview's workspace (docs/interview-prep.md).
  learn('/interview/$prepId', InterviewPrepRoute),
  learn('/interview/$prepId/$tab', InterviewPrepRoute),
  learn('/mock-interview/$interviewId', MockInterviewRoute),
  // Interviews → Practice: every way to practise an interview (docs/mock-interview.md).
  page('/interviews/practice', PracticeHubRoute),
  renamed('/interview-practice'),
  // Live practice with a partner (docs/live-practice.md): the webview listens.
  // Its list is the hub's "In the same room" now.
  toHub('/live-practice'),
  learn('/live-practice/voice', VoiceSetupPage),
  learn('/live-practice/$sessionId', LivePracticeRoute),
  // Practice call with a friend over WhatsApp or Teams (docs/practice-call.md):
  // Rust captures the call's sound and the microphone. Its setup is the hub's
  // "Monitor a WhatsApp or Teams call" now.
  toHub('/practice-call'),
  learn('/practice-call/$callId', PracticeCallRoute),
  // A practice room with a friend (docs/practice-room.md): the call runs here.
  learn('/practice-room', PracticeRoomList),
  learn('/practice-room/$roomId', PracticeRoomRoute),
  learn('/progress', DesktopProgress),
  learn('/onboarding', Onboarding),
  // The portfolio site's content (docs/portfolio.md): one path per tab.
  learn('/portfolio', PortfolioPage),
  learn('/portfolio/$tab', PortfolioTabRoute),
  // Hunt: @offerpath/hunt's pages over the Tauri client.
  page('/hunt', DashboardPage),
  page('/company-scan', CompanyScanRoute),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/company-scan/$scanId',
    component: CompanyScanRoute,
  }),
  page('/jobs', JobsPage),
  createRoute({ getParentRoute: () => rootRoute, path: '/jobs/$jobId', component: JobDetailRoute }),
  // Hunt → Review queue: what waits for the user's approval, one at a time.
  page('/review-queue', () => <ReviewQueuePage />),
  page('/applications', ApplicationsPage),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/applications/$applicationId',
    component: ApplicationReviewRoute,
  }),
  page('/job-sites', JobSitesPage),
  page('/candidate', CandidatePage),
  page('/resumes', ResumesPage),
  page('/agent', AgentPage),
  page('/settings', SettingsRoute),
  page('/setup', SetupRoute),
  page('/about', AboutPage),
]);

/** Hash history in the app (Tauri serves files); tests pass a memory history. */
export function createAppRouter(history: RouterHistory = createHashHistory()) {
  return createRouter({ routeTree, history, defaultPreload: 'intent' });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
