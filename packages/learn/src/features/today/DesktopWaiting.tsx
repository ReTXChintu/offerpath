import { Button, Dialog, SidePanel } from '@offerpath/ui';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import { RequestError } from '../../components/AiOffline';
import { learnPaths, useApi, useLearnNavigate } from '../../context';

/**
 * "Waiting for your desktop" (the redesign's change 8): AI work the API keeps
 * until the desktop is back (a prep to write, a mock interview's feedback),
 * each with a cancel.
 */
export interface WaitingItem {
  kind: 'prep' | 'mock-report';
  id: string;
  title: string;
  since: string;
  link: { page: 'interview-prep' | 'mock-interview'; id: string };
}

export interface WaitingView {
  desktopOnline: boolean;
  items: WaitingItem[];
}

export const waitingKey = ['desktop', 'waiting'] as const;

export function useDesktopWaiting(enabled = true): UseQueryResult<WaitingView> {
  const api = useApi();
  return useQuery({
    queryKey: waitingKey,
    queryFn: () => api<WaitingView>('/desktop/waiting'),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useCancelWaiting() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: Pick<WaitingItem, 'kind' | 'id'>) =>
      api<WaitingView>(`/desktop/waiting/${item.kind}/${encodeURIComponent(item.id)}/cancel`, {
        method: 'POST',
      }),
    onSuccess: (view) => {
      queryClient.setQueryData(waitingKey, view);
      void queryClient.invalidateQueries({ queryKey: ['interview-preps'] });
    },
  });
}

const since = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function WaitingList({ items, onOpen }: { items: WaitingItem[]; onOpen?: () => void }) {
  const navigate = useLearnNavigate();
  const cancel = useCancelWaiting();
  return (
    <>
      <ul className="waiting-list" aria-label="Waiting for your desktop">
        {items.map((item) => (
          <li key={`${item.kind}:${item.id}`} className="waiting-item">
            <div className="col g1" style={{ minWidth: 0 }}>
              <strong className="t-small">{item.title}</strong>
              <span className="t-caption text-secondary">Waiting since {since(item.since)}</span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onOpen?.();
                navigate(
                  item.link.page === 'interview-prep'
                    ? learnPaths.interviewPrep(item.link.id)
                    : learnPaths.mockInterview(item.link.id),
                );
              }}
            >
              Open
            </Button>
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Cancel: ${item.title}`}
              loading={cancel.isPending && cancel.variables?.id === item.id}
              onClick={() => cancel.mutate(item)}
            >
              Cancel
            </Button>
          </li>
        ))}
      </ul>
      <RequestError error={cancel.error} />
    </>
  );
}

/** Today's side panel on the web: nothing when nothing waits. */
export function DesktopWaitingPanel() {
  const { data } = useDesktopWaiting();
  if (!data || data.items.length === 0) return null;
  return (
    <SidePanel
      title="Waiting for your desktop"
      eyebrow={data.desktopOnline ? 'Running now' : 'Runs when your desktop is back'}
      labelledBy="waiting-h"
    >
      <WaitingList items={data.items} />
    </SidePanel>
  );
}

/** The offline strip's link: "2 tasks waiting", opening the list. */
export function DesktopWaitingButton() {
  const { data } = useDesktopWaiting();
  const [open, setOpen] = useState(false);
  const count = data?.items.length ?? 0;
  if (count === 0) return null;
  return (
    <>
      <button type="button" className="link offline-strip-link" onClick={() => setOpen(true)}>
        {count} {count === 1 ? 'task' : 'tasks'} waiting
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Waiting for your desktop"
        description="These run when your desktop is back. Cancel any you no longer need."
      >
        <WaitingList items={data!.items} onOpen={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
