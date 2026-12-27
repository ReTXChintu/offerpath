import { useApplications } from '@offerpath/hunt';
import {
  AssistantProvider,
  ComingUp,
  DesktopOfflineStrip,
  useAssistant,
  useDesktopStatus,
  useOnboardingStatus,
} from '@offerpath/learn';
import {
  AppShell,
  CommandPalette,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuSeparator,
  SubNav,
  TopMenu,
  useCommandPaletteShortcut,
  useTheme,
  type Command,
  type NavLinkProps,
  type ThemePreference,
} from '@offerpath/ui';
import { Outlet, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

import { useAuth } from '../auth-context';

import {
  CALENDAR,
  GET_APPS,
  HUNT_PAGES,
  INTERVIEW_PAGES,
  LEARN_PAGES,
  MORE,
  PLACES,
  PORTFOLIO,
  SETTINGS,
  TODAY,
  isActive,
  isFullBleed,
  placeFor,
  type NavEntry,
} from './nav';

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

/** An anchor that navigates through the router. */
export function NavLink({ href, onClick, children, ...rest }: NavLinkProps) {
  const router = useRouter();
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    router.history.push(href);
  };
  return (
    <a href={href} onClick={go} {...rest}>
      {children}
    </a>
  );
}

/** Applications waiting for the user: approvals, questions and manual steps. */
function useWaitingCount(): number {
  const applications = useApplications();
  return (applications.data ?? []).filter((item) =>
    ['READY_FOR_REVIEW', 'WAITING_FOR_USER', 'MANUAL_ACTION_REQUIRED'].includes(
      item.application.status,
    ),
  ).length;
}

/**
 * The web app's frame (the redesign): the top menu across the full width,
 * the current place's pages under it, the offline strip while the desktop is
 * away, and Ask Offerpath as a side panel at the right.
 */
export function Shell() {
  const router = useRouter();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), []);
  useCommandPaletteShortcut(togglePalette);

  // First visit after signing up: the onboarding, once.
  const onboarding = useOnboardingStatus();
  const sentToOnboarding = useRef(false);
  useEffect(() => {
    if (sentToOnboarding.current || !onboarding.data) return;
    sentToOnboarding.current = true;
    if (!onboarding.data.completed && path === '/') router.history.push('/onboarding');
  }, [onboarding.data, path, router]);

  return (
    <AssistantProvider>
      <AppShell
        topbar={<WebTopMenu path={path} onOpenPalette={() => setPaletteOpen(true)} />}
        banner={
          <>
            <PlacePages path={path} />
            <DesktopOfflineStrip
              action={
                <NavLink href="/review-queue" className="link">
                  What waits for it
                </NavLink>
              }
            />
          </>
        }
        flush={isFullBleed(path)}
      >
        <Outlet />
        <WebCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <ComingUp />
      </AppShell>
    </AssistantProvider>
  );
}

/** "Desktop online" / "Desktop offline", as the canvas's pill. */
function DesktopPill() {
  const status = useDesktopStatus();
  if (!status.data) return null;
  const online = status.data.online;
  return (
    <span
      className={`desktop-pill ${online ? 'is-online' : 'is-offline'}`}
      title={
        online
          ? 'Your desktop is connected: AI and the job hunt run on it'
          : 'Your desktop is offline: AI grading and the job hunt wait for it'
      }
    >
      <Icon name="monitor" size={14} />
      {online ? 'Desktop online' : 'Desktop offline'}
    </span>
  );
}

function AskButton() {
  const assistant = useAssistant();
  if (!assistant) return null;
  return (
    <button
      type="button"
      className="assistant-topbar-btn"
      aria-pressed={assistant.open}
      aria-keyshortcuts={isMac ? 'Meta+J' : 'Control+J'}
      title="Ask Offerpath (Ctrl+J)"
      onClick={() => assistant.setOpen(!assistant.open)}
    >
      <Icon name="sparkles" size={16} />
      <span>Ask</span>
    </button>
  );
}

const THEMES = [
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'system', label: 'Match the system', icon: 'monitor' },
] as const;

/** The account menu: who is signed in, Settings, the apps, the theme, sign out. */
function AccountMenu() {
  const { session, auth } = useAuth();
  const router = useRouter();
  const { preference, setPreference } = useTheme();
  return (
    <Menu
      label="Account"
      trigger={<IconButton icon="user" label="Account and settings" variant="ghost" />}
    >
      <MenuLabel>{session.email}</MenuLabel>
      <MenuItem icon="settings" onSelect={() => router.history.push(SETTINGS.path)}>
        Settings
      </MenuItem>
      <MenuItem icon="download" onSelect={() => router.history.push(GET_APPS.path)}>
        Get the apps
      </MenuItem>
      <MenuSeparator />
      <MenuLabel>Theme</MenuLabel>
      <MenuRadioGroup<ThemePreference>
        value={preference}
        onChange={setPreference}
        options={THEMES}
      />
      <MenuSeparator />
      <MenuItem icon="logout" onSelect={() => void auth.logout()}>
        Sign out
      </MenuItem>
    </Menu>
  );
}

function WebTopMenu({ path, onOpenPalette }: { path: string; onOpenPalette: () => void }) {
  const waiting = useWaitingCount();
  const place = placeFor(path);
  return (
    <TopMenu
      link={NavLink}
      items={PLACES.map((p) => ({
        key: p.key,
        href: p.path,
        label: p.label,
        active: place?.key === p.key,
        badge: p.key === 'hunt' ? waiting : undefined,
      }))}
      right={
        <>
          <IconButton
            icon="search"
            label="Search pages and actions"
            aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
            onClick={onOpenPalette}
          />
          <DesktopPill />
          <AskButton />
          <AccountMenu />
        </>
      }
    />
  );
}

/** The current place's own pages, under the top menu. */
function PlacePages({ path }: { path: string }) {
  const waiting = useWaitingCount();
  const place = placeFor(path);
  if (!place || place.pages.length === 0) return null;
  return (
    <SubNav
      label={place.label}
      link={NavLink}
      items={place.pages.map((page) => ({
        key: page.path,
        href: page.path,
        label: page.label,
        active: isActive(page.path, path),
        badge: page.path === '/review-queue' ? waiting : undefined,
      }))}
    />
  );
}

function WebCommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const assistant = useAssistant();
  const { setPreference, textSize, setTextSize } = useTheme();
  const commands = useMemo<Command[]>(() => {
    const go = (entry: NavEntry, group: string): Command => ({
      id: `go:${entry.path}`,
      label: entry.label,
      group,
      icon: entry.icon,
      keywords: entry.keywords,
      onSelect: () => router.history.push(entry.path),
    });
    return [
      go(TODAY, 'Go to'),
      go(CALENDAR, 'Go to'),
      go(PORTFOLIO, 'Go to'),
      ...LEARN_PAGES.map((e) => go(e, 'Learn')),
      ...INTERVIEW_PAGES.map((e) => go(e, 'Interviews')),
      ...HUNT_PAGES.map((e) => go(e, 'Hunt remote')),
      go(SETTINGS, 'Go to'),
      go(GET_APPS, 'Go to'),
      ...MORE.map((e) => go(e, 'More')),
      {
        id: 'action:ask',
        label: 'Ask Offerpath',
        group: 'Do',
        icon: 'sparkles',
        hint: isMac ? '⌘J' : 'Ctrl J',
        keywords: 'assistant chat help',
        onSelect: () => assistant?.setOpen(true),
      },
      {
        id: 'theme:dark',
        label: 'Theme: dark',
        group: 'Appearance',
        icon: 'moon',
        onSelect: () => setPreference('dark'),
      },
      {
        id: 'theme:light',
        label: 'Theme: light',
        group: 'Appearance',
        icon: 'sun',
        onSelect: () => setPreference('light'),
      },
      {
        id: 'theme:system',
        label: 'Theme: match the system',
        group: 'Appearance',
        icon: 'monitor',
        onSelect: () => setPreference('system'),
      },
      {
        id: 'text:size',
        label: textSize === 'large' ? 'Text size: normal' : 'Text size: large',
        group: 'Appearance',
        icon: 'eye',
        keywords: 'large text bigger font zoom',
        onSelect: () => setTextSize(textSize === 'large' ? 'normal' : 'large'),
      },
    ];
  }, [router, setPreference, assistant, textSize, setTextSize]);
  const ask = useCallback(
    (query: string) =>
      assistant
        ? {
            label: `Ask Offerpath about “${query}”`,
            icon: 'sparkles' as const,
            hint: isMac ? '⌘J' : 'Ctrl J',
            onSelect: () => assistant.ask(query),
          }
        : null,
    [assistant],
  );
  return <CommandPalette open={open} onOpenChange={onOpenChange} commands={commands} ask={ask} />;
}
