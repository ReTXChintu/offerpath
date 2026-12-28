import {
  AGENT_STATE_LABELS,
  ErrorBanner,
  isAgentRunning,
  ReviewQueuePage,
  useAgentStatus,
  useStartJobHunt,
  useStopJobHunt,
} from '@offerpath/hunt';
import { Button, Panel, StatusPill } from '@offerpath/ui';

/**
 * Hunt remote's first page: the same Review queue as the desktop, as a
 * remote control (change 2). Approving, rejecting and answering a new form
 * question are requests the desktop runs through its own approval-gated
 * commands; what only the desktop can do (editing the CV, the receipt's
 * screenshot, auto-apply rules) says so with a SurfaceNotice. The desktop's
 * agent is started or stopped from the side column.
 */
export function NeedsYouPage() {
  return <ReviewQueuePage surface="web" aside={<DesktopActions />} />;
}

/** Start a job hunt / Company careers / Stop, on the desktop. */
export function DesktopActions() {
  const status = useAgentStatus();
  const start = useStartJobHunt();
  const stop = useStopJobHunt();
  const s = status.data;
  const running = s ? isAgentRunning(s.state) : false;
  const source = start.isPending ? (start.variables?.sources?.[0] ?? 'all') : null;

  return (
    <Panel
      title="Your desktop's agent"
      action={
        <StatusPill tone={running ? 'success' : 'neutral'}>
          {s ? (s.paused ? 'Paused' : AGENT_STATE_LABELS[s.state]) : 'Checking'}
        </StatusPill>
      }
    >
      <div className="t-small mb3">
        The hunt runs on your desktop, in your own Chrome. Start or stop it from here; it keeps
        going with this page closed.
        {s && s.queued > 0 ? ` ${s.queued} queued.` : ''}
      </div>
      <ErrorBanner error={start.error ?? stop.error} />
      <div className="col g2">
        <Button
          variant="primary"
          icon="play"
          loading={source === 'all'}
          disabled={start.isPending}
          onClick={() => start.mutate({})}
        >
          Start a job hunt
        </Button>
        <Button
          icon="building"
          loading={source === 'Company careers'}
          disabled={start.isPending}
          onClick={() => start.mutate({ sources: ['Company careers'] })}
        >
          Company careers
        </Button>
        <Button
          variant="danger"
          icon="stop"
          loading={stop.isPending}
          disabled={!running}
          onClick={() => stop.mutate()}
        >
          Stop
        </Button>
      </div>
      {start.isSuccess ? (
        <div className="t-caption mt3" role="status">
          {start.data?.queued
            ? 'Queued on your desktop. It starts when the agent is free.'
            : 'Started on your desktop.'}
        </div>
      ) : null}
    </Panel>
  );
}
