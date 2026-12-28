import type { IconName } from '@offerpath/ui';

export interface NavEntry {
  path: string;
  label: string;
  icon: IconName;
  /** Extra words the command palette matches. */
  keywords?: string;
}

export interface NavSection {
  label: string;
  /** The section's own overview page, if it has one. */
  path?: string;
  items: NavEntry[];
}

/*
 * The side menu (the redesign, canvas "Desktop side menu"): Today and
 * Calendar; then Hunt, Interviews, Learn and You; Agent and Settings at the
 * bottom. Interviews also lists one row per upcoming interview (Shell.tsx).
 */

export const TODAY: NavEntry = {
  path: '/',
  label: 'Today',
  icon: 'home',
  keywords: 'daily plan home start my day',
};

/** Interviews, preps, own events and Google Calendar in one place (docs/calendar.md). */
export const CALENDAR: NavEntry = {
  path: '/calendar',
  label: 'Calendar',
  icon: 'calendar',
  keywords: 'google events interviews schedule reminders agenda',
};

export const HUNT: NavSection = {
  label: 'Hunt',
  path: '/hunt',
  items: [
    {
      path: '/review-queue',
      label: 'Review queue',
      icon: 'queue',
      keywords: 'approve applications one at a time needs you waiting',
    },
    {
      path: '/applications',
      label: 'Applications',
      icon: 'send',
      keywords: 'approve review apply sent replies',
    },
    { path: '/jobs', label: 'Jobs', icon: 'briefcase', keywords: 'search postings' },
    { path: '/job-sites', label: 'Job sites', icon: 'globe', keywords: 'linkedin naukri profile' },
    {
      path: '/company-scan',
      label: 'Company scan',
      icon: 'building',
      keywords: 'careers referral refer friend company resume shortlist match',
    },
  ],
};

/** Interviews → Practice: every way to practise an interview (was "Interview practice"). */
export const PRACTICE: NavEntry = {
  path: '/interviews/practice',
  label: 'Practice',
  icon: 'mic',
  keywords:
    'interview practice practise mock interview voice camera ai partner friend whatsapp teams call link room live practice same room body language',
};

export const INTERVIEWS: NavSection = {
  label: 'Interviews',
  // Every prep, upcoming and past.
  path: '/interview-prep',
  items: [PRACTICE],
};

export const LEARN: NavSection = {
  label: 'Learn',
  items: [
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
  ],
};

export const YOU: NavSection = {
  label: 'You',
  items: [
    {
      path: '/progress',
      label: 'Progress',
      icon: 'progress',
      keywords: 'skills funnel history learning readiness streak weeks',
    },
    {
      path: '/portfolio',
      label: 'Portfolio',
      icon: 'layout',
      keywords:
        'site projects skills experience developer tools messages contact cloudinary mockup',
    },
  ],
};

export const AGENT: NavEntry = {
  path: '/agent',
  label: 'Agent',
  icon: 'bot',
  keywords: 'activity queue runs logs',
};

export const SETTINGS: NavEntry = {
  path: '/settings',
  label: 'Settings',
  icon: 'settings',
  keywords: 'account sources chrome appearance theme large text auto-apply',
};

export const BOTTOM: NavEntry[] = [AGENT, SETTINGS];

/** Pages reached from other pages (and the palette) rather than the side menu. */
export const MORE: NavEntry[] = [
  {
    path: '/interview-prep/new',
    label: 'Prepare for an interview',
    icon: 'plus',
    keywords: 'new interview prep job description',
  },
  {
    path: '/interview-prep',
    label: 'All interview preps',
    icon: 'calendarPlus',
    keywords: 'interviews upcoming past questions plan',
  },
  { path: '/interviews', label: 'Mock interviews', icon: 'interview', keywords: 'mock classic' },
  { path: '/hunt', label: 'Hunt overview', icon: 'dashboard', keywords: 'dashboard' },
  {
    path: '/learn/plugins',
    label: 'Learn plugins',
    icon: 'learn',
    keywords: 'install plugins library sql graphql react node',
  },
  { path: '/candidate', label: 'Candidate profile', icon: 'user', keywords: 'skills experience' },
  { path: '/resumes', label: 'Resumes', icon: 'fileText', keywords: 'cv master' },
  { path: '/setup', label: 'Setup', icon: 'check', keywords: 'first run claude chrome' },
  { path: '/about', label: 'About and updates', icon: 'info', keywords: 'version update' },
];

/** Old paths and where they live now (change 9: the renames). Both routers redirect them. */
export const RENAMED: Record<string, string> = {
  '/practice': '/exercises',
  '/recall': '/review',
  '/interview-practice': '/interviews/practice',
  // Merged (docs/surfaces.md "Features that overlap"): Roadmap into Path,
  // Learn's progress into the one Progress page, classic Learn into Learn.
  '/roadmap': '/learn/path',
  '/learn/progress': '/progress',
  '/learn-classic': '/learn',
};

/** Pages that belong to a menu entry without sharing its path. */
const ALSO: Record<string, string[]> = {
  '/learn': [],
  '/exercises': ['/exercise', '/project', '/challenge', '/mission'],
  '/interviews/practice': ['/mock-interview', '/live-practice', '/practice-call', '/practice-room'],
  // An interview's workspace (/interview/:id/:tab) is under Interviews.
  '/interview-prep': ['/interview'],
  '/review-queue': [],
};

/** Paths that must not light up a parent entry (Practice lives under /interviews). */
const NOT_UNDER: Record<string, string[]> = {
  '/interview-prep': ['/interview-prep/new'],
  '/learn': ['/learn/path'],
};

/** Whether a menu entry is the current page (sub-pages count: /jobs/42 → Jobs). */
export function isActive(entryPath: string, current: string): boolean {
  if (entryPath === '/') return current === '/';
  if (NOT_UNDER[entryPath]?.includes(current)) return false;
  return [entryPath, ...(ALSO[entryPath] ?? [])].some(
    (p) => current === p || current.startsWith(`${p}/`),
  );
}

/** Every entry, for the palette and the top bar's crumb. */
export const ALL_ENTRIES: NavEntry[] = [
  TODAY,
  CALENDAR,
  ...HUNT.items,
  ...INTERVIEWS.items,
  ...LEARN.items,
  ...YOU.items,
  ...BOTTOM,
  ...MORE,
];

/** The current page's name for the top bar ("Review queue", "Settings"). */
export function crumbFor(path: string): string {
  const exact = ALL_ENTRIES.find((e) => e.path === path);
  if (exact) return exact.label;
  const owner = ALL_ENTRIES.filter((e) => e.path !== '/' && isActive(e.path, path)).sort(
    (a, b) => b.path.length - a.path.length,
  )[0];
  if (owner) return owner.label;
  if (path.startsWith('/interview-prep/') || path.startsWith('/interview/')) return 'Interview';
  return '';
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
