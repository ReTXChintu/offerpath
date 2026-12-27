import type { IconName } from '@offerpath/ui';

export interface NavEntry {
  path: string;
  label: string;
  icon: IconName;
  /** Extra words the command palette matches. */
  keywords?: string;
}

/** Plan section 5.3: the learning side in full, the hunt as a remote control. */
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

export const GROW: NavEntry[] = [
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
];

/** The old Learn, until the new one replaces it (plan phase 8); reached from the palette. */
export const LEARN_CLASSIC: NavEntry = {
  path: '/learn-classic',
  label: 'Learn (classic)',
  icon: 'learn',
  keywords: 'concepts tutor technologies old',
};

/** Reached from the palette (and the Interview prep page) rather than the sidebar. */
export const NEW_PREP: NavEntry = {
  path: '/interview-prep/new',
  label: 'Prepare for an interview',
  icon: 'plus',
  keywords: 'new interview prep job description',
};

export const HUNT: NavEntry[] = [
  { path: '/hunt', label: 'Needs you', icon: 'bell', keywords: 'approvals questions start stop' },
  { path: '/applications', label: 'Applications', icon: 'send', keywords: 'approve review' },
  { path: '/jobs', label: 'Jobs', icon: 'briefcase', keywords: 'search postings' },
  {
    path: '/company-scan',
    label: 'Company scan',
    icon: 'building',
    keywords: 'careers referral refer friend company resume shortlist match',
  },
];

export const PROGRESS: NavEntry = {
  path: '/progress',
  label: 'Progress',
  icon: 'progress',
  keywords: 'skills funnel coding score',
};

/** The portfolio site's content: settings, projects, skills, experience, tools, messages. */
export const PORTFOLIO: NavEntry = {
  path: '/portfolio',
  label: 'Portfolio',
  icon: 'layout',
  keywords: 'site projects skills experience developer tools messages contact cloudinary',
};

export const SETTINGS: NavEntry = {
  path: '/settings',
  label: 'Settings',
  icon: 'settings',
  keywords: 'account devices downloads goal models',
};

/** The desktop installer and the Android app (Settings → Downloads). */
export const GET_APPS: NavEntry = {
  path: '/settings?tab=downloads',
  label: 'Get the apps',
  icon: 'download',
  keywords: 'download install windows android apk desktop phone',
};

/** Pages that belong to a sidebar entry without sharing its path. */
const ALSO: Record<string, string[]> = {
  '/learn-classic': ['/concept'],
  '/practice': ['/exercise', '/project', '/challenge', '/mission'],
  '/interview-prep': [],
  '/interview-practice': ['/mock-interview', '/live-practice', '/practice-call', '/practice-room'],
};

/** Whether a sidebar entry is the current page (sub-pages count: /jobs/42 → Jobs). */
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
