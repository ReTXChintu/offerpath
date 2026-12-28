import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type CSSProperties,
  type ReactNode,
} from 'react';

import type { LearnClient, RequestOptions } from './lib/api';

/**
 * The learning side's own places. Hosts (the desktop's and the web app's
 * routers) register a route for each of these paths and hand the pages a
 * navigator; the pages never import a router.
 */
export const learnPaths = {
  today: '/',
  // Merged into Path; the old address redirects.
  roadmap: '/learn/path',
  // The new Learn: playground plugins (docs/learn.md).
  learn: '/learn',
  learnPlugins: '/learn/plugins',
  learnPath: '/learn/path',
  // One Progress page (Learning and the hunt); /learn/progress redirects to it.
  learnProgress: '/progress',
  // An interview's Learn track (docs/learn.md "Learn tracks"): the workspace's
  // Learn first tab (/learn/track/:prepId redirects there).
  learnTrack: (prepId: string) => `/interview/${encodeURIComponent(prepId)}/learn`,
  // One Review queue for every mistake (was Recall at /recall).
  review: '/review',
  learnPlugin: (pluginId: string) => `/learn/${encodeURIComponent(pluginId)}`,
  learnLesson: (pluginId: string, lessonId: string, stepId?: string) =>
    `/learn/${encodeURIComponent(pluginId)}/${encodeURIComponent(lessonId)}${stepId ? `/${encodeURIComponent(stepId)}` : ''}`,
  // The old Learn (technologies and concepts), until it is removed (plan phase 8).
  learnClassic: '/learn-classic',
  technology: (technologyId: string) => `/learn-classic/${encodeURIComponent(technologyId)}`,
  concept: (conceptId: string) => `/concept/${encodeURIComponent(conceptId)}`,
  exercise: (exerciseId: string) => `/exercise/${encodeURIComponent(exerciseId)}`,
  project: (exerciseId: string) => `/project/${encodeURIComponent(exerciseId)}`,
  // Coding exercises (was "Practice" at /practice; the old path redirects).
  practice: '/exercises',
  // The old mission URL; missions are steps of the missions plugin now (MissionRedirect).
  mission: (missionId: string) => `/mission/${encodeURIComponent(missionId)}`,
  challenge: (exerciseId: string) => `/challenge/${encodeURIComponent(exerciseId)}`,
  // Spaced review of every mistake (was "Recall" at /recall; the old path redirects).
  recall: '/review',
  interviews: '/interviews',
  interview: (interviewId: string) => `/interviews/${encodeURIComponent(interviewId)}`,
  // Interview prep: a real interview's plan and likely questions.
  interviewPreps: '/interview-prep',
  interviewPrepNew: '/interview-prep/new',
  // One real interview's workspace (docs/interview-prep.md): Overview, Learn
  // first, Questions, Practice and Cheat sheet, one tab each. It merged the
  // prep page (/interview-prep/:id, which redirects here), the Practice
  // hub's entry point for a prep and its mock reports.
  interviewPrep: (prepId: string, tab?: WorkspaceTab) =>
    `/interview/${encodeURIComponent(prepId)}${tab && tab !== 'overview' ? `/${tab}` : ''}`,
  // A mock interview for a prep, by the interview's id (the phone's linkPage 'mock-interview').
  mockInterview: (interviewId: string) => `/mock-interview/${encodeURIComponent(interviewId)}`,
  // Practice (docs/mock-interview.md, "The Practice hub"): one place for every
  // way to practise an interview: with Offerpath AI, or with a partner.
  // Interviews → Practice (was /interview-practice; the old path redirects).
  practiceHub: '/interviews/practice',
  practiceHubFor: (options: {
    prepId?: string | null;
    with?: PracticeChoice | null;
    minutes?: PracticeMinutes | null;
  }) => {
    const q = new URLSearchParams();
    if (options.prepId) q.set('prepId', options.prepId);
    if (options.with) q.set('with', options.with);
    if (options.minutes) q.set('minutes', String(options.minutes));
    const qs = q.toString();
    return qs ? `/interviews/practice?${qs}` : '/interviews/practice';
  },
  // Live practice with a partner (docs/live-practice.md): sessions and "Your voice".
  livePractice: '/live-practice',
  livePracticeVoice: '/live-practice/voice',
  livePracticeSession: (sessionId: string) => `/live-practice/${encodeURIComponent(sessionId)}`,
  // Practice call (docs/practice-call.md): a practice interview with a friend over a call.
  practiceCalls: '/practice-call',
  practiceCall: (callId: string) => `/practice-call/${encodeURIComponent(callId)}`,
  // A practice room with a friend, over WebRTC (docs/practice-room.md).
  practiceRooms: '/practice-room',
  practiceRoom: (roomId: string) => `/practice-room/${encodeURIComponent(roomId)}`,
  // Interviews, preps, own events and Google Calendar (docs/calendar.md).
  calendar: '/calendar',
  progress: '/progress',
  onboarding: '/onboarding',
  settings: '/settings?tab=goal',
  aiSettings: '/settings?tab=ai',
  // The hunt's pages, which Today links to (both hosts serve them here).
  applications: '/applications',
  application: (applicationId: string) => `/applications/${encodeURIComponent(applicationId)}`,
} as const;

/** The interview workspace's tabs, as its address says them (`/interview/:id/:tab`). */
export const WORKSPACE_TABS = [
  'overview',
  'learn',
  'questions',
  'practice',
  'cheat-sheet',
] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];

/** A tab from an address segment; anything unknown is the Overview. */
export function workspaceTab(value: unknown): WorkspaceTab {
  return (WORKSPACE_TABS as readonly unknown[]).includes(value)
    ? (value as WorkspaceTab)
    : 'overview';
}

/**
 * The Practice hub's choices, as `?with=` says them: the AI interviewer, the
 * partner options, and each way to practise with a partner.
 */
export type PracticeChoice = 'ai' | 'partner' | 'call' | 'link' | 'room';

/** The Practice hub's "How long?", in minutes. */
export type PracticeMinutes = 5 | 15 | 30;

/** Where an exercise-shaped item opens: projects have their own workspace. */
export function exercisePath(kind: string, exerciseId: string): string {
  return kind === 'PROJECT' ? learnPaths.project(exerciseId) : learnPaths.exercise(exerciseId);
}

/** How the learning pages move between places, injected by the host's router. */
export interface LearnNavigator {
  /** The href to put on an anchor for an app path. */
  href(path: string): string;
  navigate(path: string, options?: { replace?: boolean }): void;
  back(): void;
}

interface LearnContextValue {
  client: LearnClient;
  navigator: LearnNavigator;
  /** Which app is showing the pages; a few sentences differ. */
  surface: 'desktop' | 'web';
}

const LearnContext = createContext<LearnContextValue | null>(null);

/**
 * Gives the learning pages their API client and navigation. Mount it inside a
 * TanStack Query `QueryClientProvider`.
 */
export function LearnProvider({
  client,
  navigator,
  surface = 'web',
  children,
}: {
  client: LearnClient;
  navigator: LearnNavigator;
  surface?: 'desktop' | 'web';
  children: ReactNode;
}) {
  const value = useMemo(() => ({ client, navigator, surface }), [client, navigator, surface]);
  return <LearnContext.Provider value={value}>{children}</LearnContext.Provider>;
}

function useLearnContext(): LearnContextValue {
  const ctx = useContext(LearnContext);
  if (!ctx) throw new Error('Learning pages must be rendered inside <LearnProvider>.');
  return ctx;
}

export type ApiRequest = <T>(path: string, options?: RequestOptions) => Promise<T>;

/** The client's request function. Stable for as long as the client is. */
export function useApi(): ApiRequest {
  const { client } = useLearnContext();
  return useMemo<ApiRequest>(
    () =>
      <T,>(path: string, options?: RequestOptions) =>
        client.request<T>(path, options),
    [client],
  );
}

/** The client itself, for what `useApi` can't do (downloads). */
export function useLearnClient(): LearnClient {
  return useLearnContext().client;
}

export function useLearnNavigator(): LearnNavigator {
  return useLearnContext().navigator;
}

export function useSurface(): 'desktop' | 'web' {
  return useLearnContext().surface;
}

/**
 * react-router's `useNavigate`, in the shape ForgeRoutine's pages used:
 * `navigate(path)`, `navigate(path, { replace })`, `navigate(-1)`.
 */
export function useLearnNavigate(): (to: string | -1, options?: { replace?: boolean }) => void {
  const navigator = useLearnNavigator();
  return useCallback(
    (to: string | -1, options?: { replace?: boolean }) => {
      if (to === -1) navigator.back();
      else navigator.navigate(to, options);
    },
    [navigator],
  );
}

/** An anchor to an app path, navigating through the host's router. */
export function LearnLink({
  to,
  className,
  style,
  children,
  'aria-label': ariaLabel,
}: {
  to: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  'aria-label'?: string;
}) {
  const navigator = useLearnNavigator();
  return (
    <a
      href={navigator.href(to)}
      className={className}
      style={style}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigator.navigate(to);
      }}
    >
      {children}
    </a>
  );
}
