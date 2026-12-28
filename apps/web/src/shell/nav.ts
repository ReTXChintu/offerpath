import type { IconName } from '@offerpath/ui';

export interface NavEntry {
  path: string;
  label: string;
  icon: IconName;
  /** Extra words the command palette matches. */
  keywords?: string;
}

/** A place in the top menu, with its own pages in the row under it. */
export interface NavPlace {
  key: string;
  label: string;
  /** Where the top menu item goes. */
  path: string;
  pages: NavEntry[];
}

/*
 * The web app's top menu (the redesign, canvas "Web top menu"): Today,
 * Learn, Interviews, Hunt remote, Calendar, Portfolio. A place with several
 * pages shows them in a row under the menu (Learn: Learn, Review, Exercises,
 * Path, Progress). The desktop's side menu has the same groups.
 */

export const TODAY: NavEntry = {
  path: '/',
  label: 'Today',
  icon: 'home',
  keywords: 'daily plan home start my day',
};

export const CALENDAR: NavEntry = {
  path: '/calendar',
  label: 'Calendar',
  icon: 'calendar',
  keywords: 'google events interviews schedule reminders agenda',
};

export const LEARN_PAGES: NavEntry[] = [
  {
    path: '/learn',
    label: 'Learn',
    icon: 'learn',
    keywords: 'playgrounds plugins lessons sql graphql streak tracks',
  },
  {
    path: '/review',
    label: 'Review',
    icon: 'review',
    keywords: 'recall flashcards mistakes spaced repetition due cards prep mock explain practice',
  },
  {
    path: '/exercises',
    label: 'Exercises',
    icon: 'practice',
    keywords: 'coding practice projects challenges missions',
  },
  // Roadmap merged into Path (docs/surfaces.md); /roadmap redirects here.
  {
    path: '/learn/path',
    label: 'Path',
    icon: 'route',
    keywords: 'roadmap goal skill tree path next interview track',
  },
  {
    path: '/progress',
    label: 'Progress',
    icon: 'progress',
    keywords: 'skills funnel learning readiness streak weeks',
  },
];

export const INTERVIEW_PAGES: NavEntry[] = [
  {
    path: '/interview-prep',
    label: 'Interviews',
    icon: 'calendarPlus',
    keywords: 'interview prep job description questions plan upcoming workspace',
  },
  {
    path: '/interviews/practice',
    label: 'Practice',
    icon: 'mic',
    keywords:
      'interview practice practise mock interview voice camera ai partner friend call link room live practice',
  },
  { path: '/interviews', label: 'Mock interviews', icon: 'interview', keywords: 'mock classic' },
];

export const HUNT_PAGES: NavEntry[] = [
  {
    path: '/review-queue',
    label: 'Review queue',
    icon: 'queue',
    keywords: 'needs you approvals questions start stop one at a time',
  },
  { path: '/applications', label: 'Applications', icon: 'send', keywords: 'approve review' },
  { path: '/jobs', label: 'Jobs', icon: 'briefcase', keywords: 'search postings' },
  {
    path: '/company-scan',
    label: 'Company scan',
    icon: 'building',
    keywords: 'careers referral refer friend company resume shortlist match',
  },
  {
    path: '/job-sites',
    label: 'Job sites',
    icon: 'globe',
    keywords: 'linkedin naukri profile desktop only',
  },
];

export const PORTFOLIO: NavEntry = {
  path: '/portfolio',
  label: 'Portfolio',
  icon: 'layout',
  keywords: 'site projects skills experience developer tools messages contact cloudinary',
};

export const PLACES: NavPlace[] = [
  { key: 'today', label: 'Today', path: '/', pages: [] },
  { key: 'learn', label: 'Learn', path: '/learn', pages: LEARN_PAGES },
  { key: 'interviews', label: 'Interviews', path: '/interview-prep', pages: INTERVIEW_PAGES },
  { key: 'hunt', label: 'Hunt remote', path: '/review-queue', pages: HUNT_PAGES },
  { key: 'calendar', label: 'Calendar', path: '/calendar', pages: [] },
  { key: 'portfolio', label: 'Portfolio', path: '/portfolio', pages: [] },
];

export const SETTINGS: NavEntry = {
  path: '/settings',
  label: 'Settings',
  icon: 'settings',
  keywords: 'account devices downloads goal models appearance theme large text',
};

/** The desktop installer and the Android app (Settings → Downloads). */
export const GET_APPS: NavEntry = {
  path: '/settings?section=downloads',
  label: 'Get the apps',
  icon: 'download',
  keywords: 'download install windows android apk desktop phone',
};

/** Reached from the palette rather than the menu. */
export const MORE: NavEntry[] = [
  {
    path: '/interview-prep/new',
    label: 'Prepare for an interview',
    icon: 'plus',
    keywords: 'new interview prep job description',
  },
  {
    path: '/learn/plugins',
    label: 'Learn plugins',
    icon: 'learn',
    keywords: 'install plugins library sql graphql react node',
  },
];

/** Old paths and where they live now (change 9: the renames). The router redirects them. */
export const RENAMED: Record<string, string> = {
  '/practice': '/exercises',
  '/recall': '/review',
  '/interview-practice': '/interviews/practice',
  // The web's "Needs you" is the Review queue now.
  '/hunt': '/review-queue',
  // Merged (docs/surfaces.md "Features that overlap"): Roadmap into Path,
  // Learn's progress into the one Progress page, classic Learn into Learn.
  '/roadmap': '/learn/path',
  '/learn/progress': '/progress',
  '/learn-classic': '/learn',
};

/**
 * Pages that need the desktop app (docs/surfaces.md): the web has no
 * Chrome, local files or Claude CLI of its own. The web shows a clear "Open
 * in the desktop app" page at these addresses instead of nothing.
 */
export const DESKTOP_ONLY: Record<string, { title: string; why: string }> = {
  '/job-sites': {
    title: 'Job sites',
    why: 'Syncing your LinkedIn and Naukri profiles runs in your own Chrome on the desktop, with your sign-ins.',
  },
  '/agent': {
    title: 'Agent',
    why: 'The agent runs on your desktop: its activity, runs and logs are kept there.',
  },
  '/candidate': {
    title: 'Candidate profile',
    why: 'Your master resume, experience and saved answers are kept in the desktop app’s own files.',
  },
  '/resumes': {
    title: 'Resumes',
    why: 'Tailored resumes and cover letters are files on your desktop.',
  },
  '/setup': {
    title: 'Setup',
    why: 'Setting up Claude and Chrome happens on the computer that runs them.',
  },
};

/** Pages that belong to a menu entry without sharing its path. */
const ALSO: Record<string, string[]> = {
  '/learn': [],
  '/exercises': ['/exercise', '/project', '/challenge', '/mission'],
  '/interviews/practice': ['/mock-interview', '/live-practice', '/practice-call', '/practice-room'],
  // An interview's workspace (/interview/:id/:tab) is under Interviews.
  '/interview-prep': ['/interview'],
};

/** Whether a menu entry is the current page (sub-pages count: /jobs/42 → Jobs). */
export function isActive(entryPath: string, current: string): boolean {
  if (entryPath === '/') return current === '/';
  // /interviews/practice is its own entry, not a mock interview.
  if (entryPath === '/interviews' && current.startsWith('/interviews/practice')) return false;
  // Path has its own entry under Learn.
  if (entryPath === '/learn' && current === '/learn/path') return false;
  return [entryPath, ...(ALSO[entryPath] ?? [])].some(
    (p) => current === p || current.startsWith(`${p}/`),
  );
}

/** The top menu's place for a path (its own path or one of its pages). */
export function placeFor(current: string): NavPlace | undefined {
  return PLACES.find(
    (place) =>
      (place.path !== '/' && isActive(place.path, current)) ||
      (place.path === '/' && current === '/') ||
      place.pages.some((p) => isActive(p.path, current)),
  );
}

/** Pages that own the whole content area: editors, the terminal, a live interview, onboarding. */
export function isFullBleed(path: string): boolean {
  return (
    /^\/(exercise|project|challenge|mission)\/[^/]+$/.test(path) ||
    // A Learn step: /learn/:pluginId/:lessonId[/:stepId].
    /^\/learn\/(?!plugins$|path$|progress$|track\/)[^/]+\/[^/]+(\/[^/]+)?$/.test(path) ||
    // A mock interview session; /interviews/practice is the Practice hub, a page.
    /^\/interviews\/(?!practice$)[^/]+$/.test(path) ||
    path === '/onboarding'
  );
}
