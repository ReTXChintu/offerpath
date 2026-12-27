import {
  AboutPage,
  AgentPage,
  ApplicationsPage,
  CandidatePage,
  DashboardPage,
  JobSitesPage,
  JobsPage,
  ResumesPage,
} from '@offerpath/hunt';
import {
  CalendarPage,
  InterviewGuide,
  InterviewPrepList,
  hubSearch,
  LearnHome,
  LearnPathPage,
  LearnPluginsPage,
  LearnProgressPage,
  Onboarding,
  PRACTICE_REDIRECTS,
  PracticePage,
  PracticeRoomList,
  PrepCreate,
  RecallPage,
  RoadmapPage,
  Technologies,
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
  ConceptRoute,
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
  TechnologyRoute,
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
        to: '/interview-practice',
        search: hubSearch(PRACTICE_REDIRECTS[path]!, search as Record<string, unknown>),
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
  learn('/roadmap', RoadmapPage),
  // Learn: playground plugins (docs/learn.md); the old Learn is at /learn-classic.
  learn('/learn', LearnHome),
  learn('/learn/plugins', LearnPluginsPage),
  learn('/learn/path', LearnPathPage),
  learn('/learn/progress', LearnProgressPage),
  learn('/learn/$pluginId', LearnPluginRoute),
  learn('/learn/$pluginId/$lessonId', LearnStepRoute),
  learn('/learn/$pluginId/$lessonId/$stepId', LearnStepRoute),
  learn('/learn-classic', Technologies),
  learn('/learn-classic/$technologyId', TechnologyRoute),
  learn('/concept/$conceptId', ConceptRoute),
  learn('/practice', PracticePage),
  learn('/exercise/$exerciseId', ExerciseRoute),
  learn('/project/$exerciseId', ProjectRoute),
  learn('/challenge/$exerciseId', ChallengeRoute),
  // Missions run on this computer and need no account.
  page('/mission/$missionId', MissionRoute),
  learn('/recall', RecallPage),
  learn('/interviews', InterviewGuide),
  learn('/interviews/$interviewId', InterviewRoute),
  learn('/interview-prep', InterviewPrepList),
  learn('/interview-prep/new', PrepCreate),
  learn('/interview-prep/$prepId', InterviewPrepRoute),
  learn('/mock-interview/$interviewId', MockInterviewRoute),
  // Learn → Practice: every way to practise an interview (docs/mock-interview.md).
  page('/interview-practice', PracticeHubRoute),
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
