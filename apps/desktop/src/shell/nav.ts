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

/** Plan section 5.2: Today; Grow; Hunt; Progress; then Agent and Settings at the bottom. */
export const TODAY: NavEntry = {
  path: '/',
  label: 'Today',
  icon: 'home',
  keywords: 'daily plan home',
};

/** Interviews, preps, own events and Google Calendar in one place (docs/calendar.md). */
export const CALENDAR: NavEntry = {
  path: '/calendar',
  label: 'Calendar',
  icon: 'calendar',
  keywords: 'google events interviews schedule reminders agenda',
};

export const GROW: NavSection = {
  label: 'Grow',
  items: [
    { path: '/roadmap', label: 'Roadmap', icon: 'route', keywords: 'goal skill tree' },
    {
      path: '/learn',
      label: 'Learn',
      icon: 'learn',
      keywords: 'playgrounds plugins lessons sql graphql streak review',
    },
    { path: '/practice', label: 'Practice', icon: 'practice', keywords: 'exercises coding' },
    { path: '/recall', label: 'Recall', icon: 'brain', keywords: 'review flashcards' },
    { path: '/interviews', label: 'Interviews', icon: 'interview', keywords: 'mock' },
    {
      path: '/interview-prep',
      label: 'Interview prep',
      icon: 'calendarPlus',
      keywords: 'job description questions plan practise upcoming',
    },
    {
      path: '/interview-practice',
      label: 'Interview practice',
      icon: 'mic',
      keywords:
        'practise mock interview voice camera ai partner friend whatsapp teams call link room live practice same room body language',
    },
  ],
};

export const HUNT: NavSection = {
  label: 'Hunt',
  path: '/hunt',
  items: [
    { path: '/jobs', label: 'Jobs', icon: 'briefcase', keywords: 'search postings' },
    {
      path: '/applications',
      label: 'Applications',
      icon: 'send',
      keywords: 'approve review apply',
    },
    { path: '/job-sites', label: 'Job sites', icon: 'globe', keywords: 'linkedin naukri profile' },
    {
      path: '/company-scan',
      label: 'Company scan',
      icon: 'building',
      keywords: 'careers referral refer friend company resume shortlist match',
    },
  ],
};

export const PROGRESS: NavEntry = {
  path: '/progress',
  label: 'Progress',
  icon: 'progress',
  keywords: 'skills funnel history',
};

/** The portfolio site's content: settings, projects, skills, experience, tools, messages. */
export const PORTFOLIO: NavEntry = {
  path: '/portfolio',
  label: 'Portfolio',
  icon: 'layout',
  keywords: 'site projects skills experience developer tools messages contact cloudinary mockup',
};

export const BOTTOM: NavEntry[] = [
  { path: '/agent', label: 'Agent', icon: 'bot', keywords: 'activity queue runs logs' },
  { path: '/settings', label: 'Settings', icon: 'settings', keywords: 'account sources chrome' },
];

/** Pages reached from other pages (and the palette) rather than the sidebar. */
export const MORE: NavEntry[] = [
  {
    path: '/interview-prep/new',
    label: 'Prepare for an interview',
    icon: 'plus',
    keywords: 'new interview prep job description',
  },
  { path: '/hunt', label: 'Hunt overview', icon: 'dashboard', keywords: 'dashboard' },
  // The old Learn, until the new one replaces it (plan phase 8).
  {
    path: '/learn-classic',
    label: 'Learn (classic)',
    icon: 'learn',
    keywords: 'concepts tutor technologies old',
  },
  { path: '/candidate', label: 'Candidate profile', icon: 'user', keywords: 'skills experience' },
  { path: '/resumes', label: 'Resumes', icon: 'fileText', keywords: 'cv master' },
  { path: '/setup', label: 'Setup', icon: 'check', keywords: 'first run claude chrome' },
  { path: '/about', label: 'About and updates', icon: 'info', keywords: 'version update' },
];

/** Whether a sidebar entry is the current page (sub-pages count: /jobs/42 → Jobs). */
/** Pages that belong to a sidebar entry without sharing its path. */
const ALSO: Record<string, string[]> = {
  '/learn-classic': ['/concept'],
  '/practice': ['/exercise', '/project', '/challenge', '/mission'],
  '/interview-prep': [],
  '/interview-practice': ['/mock-interview', '/live-practice', '/practice-call', '/practice-room'],
};

export function isActive(entryPath: string, current: string): boolean {
  if (entryPath === '/') return current === '/';
  return [entryPath, ...(ALSO[entryPath] ?? [])].some(
    (p) => current === p || current.startsWith(`${p}/`),
  );
}

/** Pages that own the whole content area: editors, the terminal, a live interview, onboarding. */
export function isFullBleed(path: string): boolean {
  return (
    /^\/(exercise|project|challenge|mission)\/[^/]+$/.test(path) ||
    // A Learn step: /learn/:pluginId/:lessonId[/:stepId].
    /^\/learn\/(?!plugins$|path$|progress$)[^/]+\/[^/]+(\/[^/]+)?$/.test(path) ||
    /^\/interviews\/[^/]+$/.test(path) ||
    path === '/onboarding'
  );
}
