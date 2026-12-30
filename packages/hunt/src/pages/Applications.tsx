import {
  Badge,
  Button,
  CountBadge,
  EmptyState,
  Input,
  PageLayout,
  SegmentedControl,
  SidePanel,
  Table,
} from '@offerpath/ui';
import { useMemo, useState } from 'react';

import { useHuntNavigator } from '../client';
import { ErrorBanner, HuntStatusBadge, InfoBanner, LocationFilter } from '../components/common';
import { MatchCell } from '../components/MatchCell';
import { isBulkRejectable, RejectAllButton } from '../components/RejectAllButton';
import { filterApplications, locationOptions, timeAgo } from '../logic';
import {
  useAgentStatus,
  useApplications,
  useCheckInbox,
  useRuns,
  useSettings,
  useSetupStatus,
} from '../queries';
import type { ApplicationStatus } from '../types';

/** Statuses that wait for the user's yes or answers: they are worked in the review queue. */
const NEEDS_YOU: ApplicationStatus[] = ['READY_FOR_REVIEW', 'WAITING_FOR_USER'];

type Bucket = 'PENDING' | 'ALL' | 'APPLIED' | 'REJECTED';
const BUCKETS: { key: Bucket; label: string; statuses?: ApplicationStatus[] }[] = [
  {
    key: 'PENDING',
    label: 'Needs attention',
    statuses: [
      'READY_FOR_REVIEW',
      'WAITING_FOR_USER',
      'MANUAL_ACTION_REQUIRED',
      'APPROVED',
      'APPLYING',
    ],
  },
  { key: 'APPLIED', label: 'Applied', statuses: ['APPLIED', 'INTERVIEW', 'OFFER'] },
  { key: 'REJECTED', label: 'Rejected / withdrawn', statuses: ['REJECTED', 'WITHDRAWN'] },
  { key: 'ALL', label: 'All' },
];

export function ApplicationsPage() {
  const apps = useApplications();
  const nav = useHuntNavigator();
  const [bucket, setBucket] = useState<Bucket>('PENDING');
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');
  const items = useMemo(() => {
    const b = BUCKETS.find((x) => x.key === bucket);
    return filterApplications(apps.data ?? [], b?.statuses, query, location);
  }, [apps.data, bucket, query, location]);
  const places = useMemo(() => locationOptions((apps.data ?? []).map((i) => i.job)), [apps.data]);
  // "Reject all" takes the shown applications that wait on you, never hidden ones.
  const waiting = useMemo(
    () =>
      items
        .filter((i) => isBulkRejectable(i.application.status))
        .map((i) => ({
          id: i.application.id,
          label: `${i.job.title} at ${i.job.company}`,
          status: i.application.status,
        })),
    [items],
  );
  const awaiting = (apps.data ?? []).filter(
    (i) => i.application.status === 'READY_FOR_REVIEW',
  ).length;
  const needsYou = (apps.data ?? []).filter((i) => NEEDS_YOU.includes(i.application.status)).length;
  const sent = (apps.data ?? []).filter((i) =>
    ['APPLIED', 'INTERVIEW', 'OFFER'].includes(i.application.status),
  ).length;
  const checkInbox = useCheckInbox();
  const agent = useAgentStatus();
  const settings = useSettings();
  const setup = useSetupStatus();
  // Checks run by themselves only in the Chrome profile the user paired.
  const unpaired = !!setup.data && !setup.data.mockMode && !setup.data.browser?.paired;
  const hours = settings.data?.inboxCheckHours ?? 0;
  const runs = useRuns(40);
  const lastCheck = runs.data?.find((r) => r.kind === 'INBOX_CHECK');

  const inboxButton = (
    <Button
      size="sm"
      icon="mail"
      onClick={() => checkInbox.mutate()}
      loading={checkInbox.isPending || agent.data?.state === 'CHECKING_INBOX'}
      disabled={sent === 0}
      title={
        hours
          ? `Also checked automatically every ${hours} hours`
          : 'Automatic checks are off (Settings)'
      }
    >
      Check Gmail for replies
    </Button>
  );

  const side = (
    <>
      <SidePanel
        eyebrow="Needs you"
        eyebrowTone={needsYou > 0 ? 'needs-you' : 'muted'}
        title={
          needsYou > 0 ? `${needsYou} waiting for your yes or answers` : 'Nothing waits for you'
        }
        action={needsYou > 0 ? <CountBadge count={needsYou} label={`${needsYou} waiting`} /> : null}
        tone={needsYou > 0 ? 'focus' : 'default'}
      >
        <p className="t-small text-muted" style={{ margin: 0 }}>
          You approve, edit or reject in the review queue, one application at a time. This list is
          for looking things up.
        </p>
        <Button
          size="sm"
          variant={needsYou > 0 ? 'primary' : 'secondary'}
          icon="arrowRight"
          onClick={() => nav.navigate({ to: 'review-queue' })}
        >
          Open the review queue
        </Button>
      </SidePanel>
      <SidePanel eyebrow="Replies" title={`${sent} sent`}>
        <p className="t-small text-muted" style={{ margin: 0 }}>
          {hours && unpaired
            ? 'Automatic Gmail checks wait until you choose a Chrome profile in Settings, under Claude and Chrome.'
            : hours
              ? `Gmail is checked for replies every ${hours} hours.`
              : 'Automatic Gmail checks are off (Settings).'}
        </p>
      </SidePanel>
    </>
  );

  return (
    <PageLayout
      eyebrow="Hunt"
      title="Applications"
      subtitle={
        awaiting > 0
          ? `${awaiting} application${awaiting === 1 ? '' : 's'} waiting for your approval`
          : 'Every submission needs your explicit approval.'
      }
      actions={inboxButton}
      side={side}
      mainWidth="minmax(0, 3fr)"
      sideWidth="minmax(260px, 1fr)"
    >
      <ErrorBanner error={apps.error ?? checkInbox.error} onRetry={() => void apps.refetch()} />
      {lastCheck?.state === 'FAILED' && agent.data?.state !== 'CHECKING_INBOX' ? (
        <InfoBanner status="warning" title={`Gmail check failed ${timeAgo(lastCheck.startedAt)}`}>
          <div className="row justify-between items-center g3 wrap">
            <span>
              {lastCheck.error ?? "Claude couldn't read Gmail."} Make sure Chrome is open with your
              own profile and Gmail signed in.
              {hours && !unpaired ? ' It retries by itself in 15 minutes.' : ''}
            </span>
            <Button
              size="xs"
              variant="primary"
              icon="mail"
              onClick={() => checkInbox.mutate()}
              loading={checkInbox.isPending}
            >
              Retry now
            </Button>
          </div>
        </InfoBanner>
      ) : lastCheck?.finishedAt ? (
        <p className="t-caption mb3">
          Gmail last checked for replies {timeAgo(lastCheck.finishedAt)}
          {!hours
            ? ' (automatic checks are off in Settings)'
            : unpaired
              ? ''
              : `; next check within ${hours} hours`}
          .
        </p>
      ) : null}
      <div className="row g4 items-center wrap">
        <div className="flex-1" style={{ minWidth: 0 }}>
          <SegmentedControl<Bucket>
            label="Show applications"
            value={bucket}
            onChange={setBucket}
            options={BUCKETS.map((b) => ({
              value: b.key,
              label: (
                <>
                  {b.label}
                  <span className="tab-count" style={{ marginLeft: 6 }}>
                    {filterApplications(apps.data ?? [], b.statuses, '', location).length}
                  </span>
                </>
              ),
            }))}
          />
        </div>
        <LocationFilter value={location} onChange={setLocation} options={places} />
        <Input
          size="sm"
          style={{ maxWidth: 240 }}
          aria-label="Search applications"
          placeholder="Search title, company"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {bucket === 'PENDING' ? (
          <RejectAllButton
            kind="applications"
            targets={waiting}
            skipped={items.length - waiting.length}
          />
        ) : null}
      </div>
      {items.length === 0 ? (
        <EmptyState
          icon="send"
          title={location || query ? 'No applications match' : 'Nothing here'}
          description={
            location || query
              ? 'Try another place or search. This only looks through your own applications; it never searches the web.'
              : bucket === 'PENDING'
                ? 'Applications prepared by the agent will show up here for your review.'
                : 'No applications in this bucket.'
          }
        />
      ) : (
        <Table interactive>
          <thead>
            <tr>
              <th style={{ width: '40%' }}>Job</th>
              <th>Match</th>
              <th>Status</th>
              <th>Updated</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.application.id}
                onClick={() =>
                  nav.navigate({ to: 'application', applicationId: item.application.id })
                }
              >
                <td>
                  <div className="cell-title">{item.job.title}</div>
                  <div className="t-caption">
                    {item.job.company} · {item.job.location || item.job.source}
                  </div>
                </td>
                <td>
                  <MatchCell score={item.analysis?.matchScore} relevant={item.analysis?.relevant} />
                </td>
                <td>
                  <div className="col g1 items-start">
                    <HuntStatusBadge status={item.application.status} />
                    {NEEDS_YOU.includes(item.application.status) ? (
                      <Badge variant="highlight" size="sm">
                        Needs you
                      </Badge>
                    ) : null}
                  </div>
                </td>
                <td className="text-muted">{timeAgo(item.application.updatedAt)}</td>
                <td>
                  {NEEDS_YOU.includes(item.application.status) ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        nav.navigate({ to: 'review-queue' });
                      }}
                    >
                      Open in the review queue
                    </Button>
                  ) : null}
                  <span
                    className={`t-caption truncate ${item.application.failureReason ? 'text-warning' : ''}`}
                    style={{ display: 'block', maxWidth: 320 }}
                  >
                    {item.application.failureReason ??
                      (item.application.pendingQuestions.length
                        ? `${item.application.pendingQuestions.length} question(s) need answers`
                        : item.application.evidence
                          ? 'Submission confirmed'
                          : '')}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </PageLayout>
  );
}
