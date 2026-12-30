import { Badge, Button, Panel } from '@offerpath/ui';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import { RequestError } from '../../components/AiOffline';
import { learnPaths, useApi, useLearnNavigate } from '../../context';
import { dayPlanKey } from '../../lib/day';

/** An employer who asked for something in an email, as the API lists it. */
export interface EmployerWaiting {
  applicationId: string;
  company: string;
  title: string;
  kind: 'QUESTION' | 'ASSESSMENT' | 'INTERVIEW' | 'OFFER';
  subject: string;
  from: string;
  summary: string;
  inSpam: boolean;
  since: string;
  dueAt: string | null;
  overdue: boolean;
  older: boolean;
  emails: number;
}

interface EmployersView {
  items: EmployerWaiting[];
}

export const employersKey = ['today', 'employers'] as const;

export function useEmployersWaiting(): UseQueryResult<EmployersView> {
  const api = useApi();
  return useQuery({
    queryKey: employersKey,
    queryFn: () => api<EmployersView>('/today/employers'),
    refetchInterval: 5 * 60_000,
    // A server from before 0.13 doesn't have it: Today just shows without it.
    retry: false,
  });
}

function useAnswered() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ applicationId, done }: { applicationId: string; done: boolean }) =>
      api<EmployersView>(`/today/employers/${encodeURIComponent(applicationId)}/done`, {
        method: done ? 'POST' : 'DELETE',
      }),
    onSuccess: (view) => {
      queryClient.setQueryData(employersKey, view);
      void queryClient.invalidateQueries({ queryKey: dayPlanKey });
    },
  });
}

const KIND_LABEL: Record<EmployerWaiting['kind'], string> = {
  QUESTION: 'Question',
  ASSESSMENT: 'Test or task',
  INTERVIEW: 'Pick a time',
  OFFER: 'Offer',
};

const dayOf = (iso: string) =>
  new Date(iso)
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    // Some browsers write "Mon, 4 Jan".
    .replace(',', '');

/** "Due today", "Due Mon 4 Jan · 5 days left", "Was due Tue 20 Oct", or when they wrote. */
export function dueLine(
  e: Pick<EmployerWaiting, 'dueAt' | 'overdue' | 'since'>,
  now = new Date(),
): string {
  if (!e.dueAt) return `Wrote ${dayOf(e.since)}, no deadline given`;
  if (e.overdue) return `Was due ${dayOf(e.dueAt)}`;
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(new Date(e.dueAt)) - midnight(now)) / 86_400_000);
  if (days <= 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due ${dayOf(e.dueAt)} · ${days} days left`;
}

/**
 * "Employers waiting for you" (user decision, 2026-12-30): first on Today,
 * since an answer to one of these is worth more than another application.
 * Nothing shows when nobody waits.
 */
export function EmployersWaitingPanel() {
  const navigate = useLearnNavigate();
  const { data } = useEmployersWaiting();
  const answered = useAnswered();
  const [showOlder, setShowOlder] = useState(false);
  const [last, setLast] = useState<EmployerWaiting | null>(null);
  const items = data?.items ?? [];
  const current = items.filter((i) => !i.older);
  const older = items.filter((i) => i.older);
  if (items.length === 0 && !last) return null;

  const row = (e: EmployerWaiting) => {
    const who = e.company || e.title || 'An employer';
    return (
      <li key={e.applicationId} className="employer-row">
        <div className="col g1 flex-1" style={{ minWidth: 220 }}>
          <div className="row g2 items-center wrap">
            <strong>{who}</strong>
            <Badge variant={e.older ? 'neutral' : 'highlight'} size="sm">
              {KIND_LABEL[e.kind]}
            </Badge>
            {e.inSpam ? (
              <Badge variant="warning" size="sm">
                In Spam
              </Badge>
            ) : null}
            <span className={e.older || !e.dueAt ? 't-small text-secondary' : 't-small'}>
              {dueLine(e)}
            </span>
          </div>
          {e.company && e.title ? <span className="t-caption">{e.title}</span> : null}
          <span className="t-small text-secondary">{e.summary || e.subject}</span>
        </div>
        <div className="row g2">
          <Button
            size="sm"
            variant={e.older ? 'secondary' : 'primary'}
            aria-label={`Open ${who}`}
            onClick={() => navigate(learnPaths.application(e.applicationId))}
          >
            Open
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label={`Done: ${who}`}
            loading={answered.isPending && answered.variables?.applicationId === e.applicationId}
            onClick={() => {
              setLast(e);
              answered.mutate({ applicationId: e.applicationId, done: true });
            }}
          >
            Done
          </Button>
        </div>
      </li>
    );
  };

  return (
    <Panel title="Employers waiting for you">
      {current.length > 0 ? (
        <ul className="employer-list">{current.map(row)}</ul>
      ) : (
        <p className="t-small text-secondary" style={{ margin: 0 }}>
          Nobody is waiting for an answer right now.
        </p>
      )}
      {older.length > 0 ? (
        <div className="mt3">
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showOlder}
            onClick={() => setShowOlder(!showOlder)}
          >
            {showOlder ? 'Hide' : 'Show'} {older.length} older{' '}
            {older.length === 1 ? 'request' : 'requests'}
          </Button>
          {showOlder ? <ul className="employer-list mt2">{older.map(row)}</ul> : null}
        </div>
      ) : null}
      {last && !answered.isPending && !answered.error ? (
        <p className="t-small text-secondary mt3" role="status" style={{ marginBottom: 0 }}>
          {last.company || last.title} is done. It comes back if they write again.{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              answered.mutate({ applicationId: last.applicationId, done: false });
              setLast(null);
            }}
          >
            Undo
          </button>
        </p>
      ) : null}
      <RequestError error={answered.error} className="mt3" />
    </Panel>
  );
}
