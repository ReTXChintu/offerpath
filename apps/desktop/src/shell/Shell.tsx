import {
  AgentPill,
  ClaudeStatusText,
  NotificationBell,
  UpdateBanner,
  isAgentRunning,
  syncLabel,
  useAboutInfo,
  useAgentStatus,
  useDashboard,
  useRemoteStatus,
  useSetupStatus,
  useStartJobHunt,
  useSyncStatus,
  useUpdateCheck,
} from '@offerpath/hunt';
import {
  AssistantProvider,
  ComingUp,
  DayBar,
  useMorningReminder,
  upcomingPreps,
  useAssistant,
  useInterviewPreps,
  useInterviewReadiness,
  type PrepView,
} from '@offerpath/learn';
import { usePortfolioUnread } from '@offerpath/portfolio';
import {
  AppShell,
  CommandPalette,
  Dot,
  Icon,
  Kbd,
  NavGroup,
  NavItem,
  Sidebar,
  SidebarBrand,
  StatusPill,
  TopBar,
  useCommandPaletteShortcut,
  useTheme,
  type Command,
} from '@offerpath/ui';
import { invoke } from '@tauri-apps/api/core';
import { Outlet, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { isTauri } from '../tauri';

import {
  AGENT,
  CALENDAR,
  HUNT,
  INTERVIEWS,
  LEARN,
  MORE,
  SETTINGS,
  TODAY,
  YOU,
  crumbFor,
  isActive,
  isFullBleed,
  type NavEntry,
} from './nav';
import { NavLink, toHref } from './NavLink';

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

/**
 * The desktop's frame (the redesign): the side menu in five groups, the top
 * bar (where you are, Ctrl+K, the live agent pill, Claude, alerts), the page
 * at full width, and Ask Offerpath (Ctrl+J) as a side panel at the right.
 */
export function Shell() {
  const router = useRouter();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const setup = useSetupStatus();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), []);
  useCommandPaletteShortcut(togglePalette);

  // First run: open the setup screen once, until setup is completed. Only
  // once per session, so the pages it links to (the profile) stay reachable.
  const sentToSetup = useRef(false);
  useEffect(() => {
    if (sentToSetup.current || !setup.data) return;
    sentToSetup.current = true;
    if (!setup.data.setupCompleted && path !== '/setup') router.history.push('/setup');
  }, [setup.data, path, router]);

  return (
    <AssistantProvider>
      <AppShell
        sidebar={<SideMenu path={path} />}
        topbar={<AppTopBar path={path} onOpenPalette={() => setPaletteOpen(true)} />}
        banner={
          <>
            <UpdateBanner />
            <DesktopDayBar path={path} />
          </>
        }
        flush={isFullBleed(path)}
      >
        <Outlet />
        <AppCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <DesktopComingUp />
        <DesktopMorning />
      </AppShell>
    </AssistantProvider>
  );
}

function Item({
  entry,
  path,
  badge,
  badgeTone,
  note,
}: {
  entry: NavEntry;
  path: string;
  badge?: number | string;
  badgeTone?: 'gold' | 'neutral';
  note?: ReactNode;
}) {
  return (
    <NavItem
      href={toHref(entry.path)}
      icon={entry.icon}
      label={entry.label}
      active={isActive(entry.path, path)}
      badge={badge}
      badgeTone={badgeTone}
      note={note}
      link={NavLink}
    />
  );
}

/** "16:00" today, "Tomorrow", else "30 Dec". */
function when(at: Date, now: Date): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(at) - day(now)) / 86_400_000);
  if (diff === 0)
    return at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  if (diff === 1) return 'Tomorrow';
  return at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** The upcoming interviews of a signed-in desktop, as menu rows. */
export function useInterviewRows(enabled: boolean) {
  const preps = useInterviewPreps({ enabled });
  // Practice questions and the Learn track, half each (docs/learn.md "Learn tracks").
  const ready = useInterviewReadiness({ enabled });
  return useMemo(() => {
    const now = new Date();
    return upcomingPreps(preps.data ?? [], now).map((prep: PrepView) => {
      const at = new Date(prep.scheduledAt);
      const readiness = ready.get(prep.id) ?? null;
      const soon = at.getTime() - now.getTime() < 24 * 60 * 60 * 1000;
      const name = prep.company ?? prep.role ?? 'Interview';
      return {
        id: prep.id,
        path: `/interview/${encodeURIComponent(prep.id)}`,
        label: `${name} · ${when(at, now)}`,
        readiness,
        soon,
        name,
      };
    });
  }, [preps.data, ready]);
}

function AskButton() {
  const assistant = useAssistant();
  if (!assistant) return null;
  return (
    <button
      type="button"
      className="nav-ask"
      aria-pressed={assistant.open}
      aria-keyshortcuts={isMac ? 'Meta+J' : 'Control+J'}
      onClick={() => assistant.setOpen(!assistant.open)}
    >
      <Icon name="sparkles" />
      <span>Ask Offerpath</span>
      <span className="nav-ask-kbd">{isMac ? '⌘J' : 'Ctrl J'}</span>
    </button>
  );
}

function SideMenu({ path }: { path: string }) {
  const dashboard = useDashboard();
  const about = useAboutInfo();
  const update = useUpdateCheck();
  const sync = useSyncStatus();
  const agent = useAgentStatus();
  const signedIn = !!sync.data?.configured;
  // The portfolio lives in the account: ask only once this desktop is signed in.
  const unread = usePortfolioUnread({ enabled: signedIn });
  const interviews = useInterviewRows(signedIn);
  const d = dashboard.data;
  // Applications waiting for the user: approvals plus questions / manual steps.
  const waiting = d ? d.total.awaitingApproval + d.total.manualAction + d.total.waitingForUser : 0;
  const working = agent.data ? isAgentRunning(agent.data.state) : false;

  return (
    <Sidebar
      label="Offerpath"
      footer={
        <>
          <Item
            entry={AGENT}
            path={path}
            note={
              working ? (
                <span className="nav-note is-ok">
                  ● {agent.data?.paused ? 'paused' : 'working'}
                </span>
              ) : undefined
            }
          />
          <Item entry={SETTINGS} path={path} />
          <NavLink href="/about" className="nav-version" title="About Offerpath">
            <span>{about.data ? `v${about.data.version}` : 'About'}</span>
            {update.data?.available ? (
              <span className="dot dot-sm dot-primary" title="Update available" />
            ) : null}
          </NavLink>
        </>
      }
    >
      <SidebarBrand href="#/" />
      <AskButton />
      <Item entry={TODAY} path={path} />
      <Item entry={CALENDAR} path={path} />
      <NavGroup label={HUNT.label} href={toHref(HUNT.path!)} link={NavLink}>
        {HUNT.items.map((entry) => (
          <Item
            key={entry.path}
            entry={entry}
            path={path}
            badge={entry.path === '/review-queue' ? waiting : undefined}
          />
        ))}
      </NavGroup>
      <NavGroup label={INTERVIEWS.label} href={toHref(INTERVIEWS.path!)} link={NavLink}>
        {interviews.map((row) => (
          <NavItem
            key={row.id}
            href={toHref(row.path)}
            icon="dot"
            iconTone={row.soon ? 'gold' : 'muted'}
            label={row.label}
            title={
              row.readiness === null
                ? `${row.name}: no practice questions yet`
                : `${row.name}: ${row.readiness}% ready`
            }
            active={path === row.path || path.startsWith(`${row.path}/`)}
            badge={row.readiness === null ? undefined : `${row.readiness}%`}
            badgeTone={row.soon ? 'gold' : 'neutral'}
            link={NavLink}
          />
        ))}
        {INTERVIEWS.items.map((entry) => (
          <Item key={entry.path} entry={entry} path={path} />
        ))}
      </NavGroup>
      <NavGroup label={LEARN.label}>
        {LEARN.items.map((entry) => (
          <Item key={entry.path} entry={entry} path={path} />
        ))}
      </NavGroup>
      <NavGroup label={YOU.label}>
        {YOU.items.map((entry) => (
          <Item
            key={entry.path}
            entry={entry}
            path={path}
            badge={entry.path === '/portfolio' ? unread : undefined}
            badgeTone="neutral"
          />
        ))}
      </NavGroup>
    </Sidebar>
  );
}

function AppTopBar({ path, onOpenPalette }: { path: string; onOpenPalette: () => void }) {
  const sync = useSyncStatus();
  const remote = useRemoteStatus();
  const syncState = syncLabel(sync.data);
  const r = remote.data;
  return (
    <TopBar
      crumb={crumbFor(path)}
      left={
        <button
          type="button"
          className="searchbar-trigger"
          onClick={onOpenPalette}
          aria-label="Search pages and actions"
          aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
        >
          <Icon name="search" size={16} />
          <span className="flex-1" style={{ textAlign: 'left' }}>
            Search or jump to…
          </span>
          <Kbd>{isMac ? '⌘K' : 'Ctrl K'}</Kbd>
        </button>
      }
      right={
        <>
          <AgentPill />
          <ClaudeStatusText />
          {/* Sync and reachability show only when something is wrong. */}
          {syncState.tone === 'warning' ? (
            <NavLink href="/settings" style={{ textDecoration: 'none' }}>
              <StatusPill tone="warning" title="Sync with your account">
                {syncState.text}
              </StatusPill>
            </NavLink>
          ) : null}
          {r?.configured && !r.connected ? (
            <NavLink
              href="/settings"
              className="status-text"
              title={r.lastError ?? 'Your phone and the web cannot reach this desktop'}
            >
              <Dot tone="warning" size="sm" />
              Phone and web can&apos;t reach this desktop
            </NavLink>
          ) : null}
          <NotificationBell />
        </>
      }
    />
  );
}

function AppCommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const assistant = useAssistant();
  const { setPreference, textSize, setTextSize } = useTheme();
  const start = useStartJobHunt();
  const sync = useSyncStatus();
  const interviews = useInterviewRows(!!sync.data?.configured);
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
      ...HUNT.items.map((e) => go(e, 'Hunt')),
      ...interviews.map((row): Command => ({
        id: `go:${row.path}`,
        label: `${row.name} interview workspace`,
        group: 'Interviews',
        icon: 'interview',
        keywords: 'interview prep workspace questions',
        hint: row.readiness === null ? undefined : `${row.readiness}% ready`,
        onSelect: () => router.history.push(row.path),
      })),
      ...INTERVIEWS.items.map((e) => go(e, 'Interviews')),
      ...LEARN.items.map((e) => go(e, 'Learn')),
      ...YOU.items.map((e) => go(e, 'You')),
      go(AGENT, 'Go to'),
      go(SETTINGS, 'Go to'),
      ...MORE.map((e) => go(e, 'More')),
      {
        id: 'action:start-hunt',
        label: 'Start a job hunt',
        group: 'Do',
        icon: 'play',
        keywords: 'run agent search apply',
        onSelect: () => start.mutate({}),
      },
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
  }, [router, setPreference, start, assistant, interviews, textSize, setTextSize]);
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

/** A system notification through the Rust side (tauri-plugin-notification). */
function notifyDesktop(title: string, body: string) {
  if (!isTauri()) return;
  void invoke('show_notification', { title, body }).catch(() => undefined);
}

/** "Start my day" playing: the bar back to it on every other page. */
function DesktopDayBar({ path }: { path: string }) {
  const sync = useSyncStatus();
  return <DayBar enabled={!!sync.data?.configured} hidden={path === '/'} />;
}

/**
 * The morning notification: "Your day is ready". Clicking it brings the app
 * forward on Today with Start my day ready; it never starts by itself.
 */
function DesktopMorning() {
  const sync = useSyncStatus();
  const router = useRouter();
  const open = useCallback((to: string) => router.history.push(to), [router]);
  useMorningReminder({
    enabled: !!sync.data?.configured && isTauri(),
    notify: notifyDesktop,
    open,
  });
  return null;
}

/** The calendar's "Coming up", once this desktop is signed in to an account. */
function DesktopComingUp() {
  const sync = useSyncStatus();
  return <ComingUp enabled={!!sync.data?.configured} notify={notifyDesktop} />;
}
