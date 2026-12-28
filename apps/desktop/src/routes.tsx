import {
  ApplicationReviewPage,
  CompanyScanPage,
  JobDetailPage,
  SettingsPage,
  SetupPage,
} from '@offerpath/hunt';
import { AiFallbackSettings, GoalEditor, LearningSettings, PracticeHub } from '@offerpath/learn';
import { AppearanceSettings } from '@offerpath/ui';
import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';

import { RequireAccount } from './learn';

/** Route wrappers: read the URL's params and hand them to the hunt pages. */
export function JobDetailRoute() {
  const { jobId } = useParams({ strict: false }) as { jobId?: string };
  return <JobDetailPage jobId={jobId ?? ''} />;
}

/** Hunt → Company scan (docs/company-scan.md); `/company-scan/<id>` opens one scan. */
export function CompanyScanRoute() {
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

export function ApplicationReviewRoute() {
  const { applicationId } = useParams({ strict: false }) as { applicationId?: string };
  return <ApplicationReviewPage applicationId={applicationId ?? ''} />;
}

/**
 * Learn → Practice: the Practice hub, with `?prepId=` and `?with=` from the
 * address. "Send a call link" switches on by itself once this app has the
 * practice room's route (`/practice-room`).
 */
export function PracticeHubRoute() {
  const search = useSearch({ strict: false }) as {
    prepId?: unknown;
    with?: unknown;
    minutes?: unknown;
  };
  const router = useRouter();
  const practiceRoom = '/practice-room' in (router.routesByPath as Record<string, unknown>);
  return (
    <RequireAccount>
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
    </RequireAccount>
  );
}

/**
 * Settings, one page of sections (the redesign): Appearance (theme and large
 * text), Goal and learning, AI, then the hunt's own sections, with "Hunt and
 * auto-apply" marked "Desktop only". `?tab=` (old links) or `?section=` opens
 * scrolled to one: `backend`/`account`, `ai`, `goal`…
 */
export function SettingsRoute() {
  const { tab, section } = useSearch({ strict: false }) as { tab?: string; section?: string };
  const target = section ?? tab;
  return (
    <SettingsPage
      // Keyed by the link's section, so a link to another one scrolls there even from within Settings.
      key={target ?? ''}
      initialTab={target}
      extraTabs={[
        {
          value: 'appearance',
          label: 'Appearance',
          description: 'Dark by default. Large text makes every page easier to read.',
          keywords: 'theme dark light system windows text size large font',
          content: <AppearanceSettings systemLabel="Match Windows" />,
        },
        {
          value: 'goal',
          label: 'Goal and learning',
          keywords: 'target role date daily minutes learning plan',
          aliases: ['learning'],
          content: (
            <RequireAccount>
              <GoalEditor />
            </RequireAccount>
          ),
        },
        {
          value: 'ai',
          label: 'AI',
          description: 'Claude on this desktop first; your OpenAI key only when it is away.',
          keywords: 'claude model openai key fallback daily cap learn',
          aliases: ['models'],
          content: (
            <RequireAccount>
              <div className="col g4">
                <LearningSettings />
                <AiFallbackSettings />
              </div>
            </RequireAccount>
          ),
        },
      ]}
    />
  );
}

/** The first-run screen. */
export function SetupRoute() {
  return (
    <SetupPage
      intro={
        <div className="mb6">
          <p className="t-body" style={{ marginTop: 0 }}>
            <strong style={{ color: 'var(--text-primary)' }}>This desktop is your AI.</strong>{' '}
            Offerpath runs Claude Code here, with your own sign-in, to find jobs, prepare
            applications in your own Chrome and, soon, to coach you. Nothing runs AI on a server,
            and nothing is submitted without your approval.
          </p>
          <p className="t-body" style={{ marginBottom: 0 }}>
            <strong style={{ color: 'var(--text-primary)' }}>Keep it running.</strong> Closing this
            window hides Offerpath to the system tray, by the clock, where it keeps working and your
            phone and the web can reach it. Open it again from the tray icon; quit from the tray
            icon&apos;s menu.
          </p>
        </div>
      }
    />
  );
}
